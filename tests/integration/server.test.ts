import { spawn, type ChildProcess } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Services } from "../../src/lib/search/services";
import { windowSeconds } from "../../src/lib/search/ratelimit";
import { enabled, esUrl, loadFixtureInto, openServices, redisUrl } from "./setup";

// window start
async function waitForFreshWindow(): Promise<void> {
  const intoWindow = Math.floor(Date.now() / 1000) % windowSeconds;
  if (intoWindow < windowSeconds - 20) return;
  await new Promise((resolve) => setTimeout(resolve, (windowSeconds - intoWindow + 1) * 1000));
}

const port = Number(process.env.TEST_PORT ?? 3201);
const base = `http://127.0.0.1:${port}/api/search`;

function waitReady(child: ChildProcess): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Server did not start")), 60000);
    child.stdout?.on("data", (chunk: Buffer) => {
      if (chunk.toString().includes("Ready on")) {
        clearTimeout(timer);
        resolve();
      }
    });
    child.on("exit", () => reject(new Error("Server exited")));
  });
}

describe.skipIf(!enabled)("the real server", () => {
  let services: Services;
  let child: ChildProcess;

  beforeAll(async () => {
    services = openServices("postings-test-server");
    await loadFixtureInto(services, "postings-test-server");
    await services.redis.flushdb();
    child = spawn(process.execPath, ["server.mjs"], {
      env: {
        ...process.env,
        NODE_ENV: "development",
        PORT: String(port),
        HOST: "127.0.0.1",
        ES_URL: esUrl,
        REDIS_URL: redisUrl,
        ES_INDEX: "postings-test-server",
      },
      stdio: ["ignore", "pipe", "inherit"],
    });
    await waitReady(child);
  }, 120000);

  afterAll(async () => {
    child?.kill();
    await services.es.indices.delete({ index: "postings-test-server", ignore_unavailable: true });
    await services.close();
  });

  it("warns on stderr when SEARCH_NOW is set", async () => {
    const warned = await new Promise<string>((resolve, reject) => {
      const probe = spawn(process.execPath, ["server.mjs"], {
        env: { ...process.env, NODE_ENV: "development", PORT: String(port + 1), HOST: "127.0.0.1", SEARCH_NOW: "2026-11-24T00:00:00Z" },
        stdio: ["ignore", "ignore", "pipe"],
      });
      const timer = setTimeout(() => reject(new Error("No warning")), 60000);
      let text = "";
      probe.stderr?.on("data", (chunk: Buffer) => {
        text += chunk.toString();
        if (!text.includes("SEARCH_NOW")) return;
        clearTimeout(timer);
        probe.kill();
        resolve(text);
      });
    });
    expect(warned).toContain("Warning: SEARCH_NOW is set (2026-11-24T00:00:00Z)");
  }, 120000);

  it("answers GET /api/search over HTTP", async () => {
    const response = await fetch(`${base}?q=dbt`, { signal: AbortSignal.timeout(100000) });
    const body = (await response.json()) as { total: number };
    expect(response.status).toBe(200);
    expect(body.total).toBe(2);
  }, 120000);

  it("answers 405 for a method other than GET", async () => {
    expect((await fetch(base, { method: "POST", body: "{}" })).status).toBe(405);
    expect((await fetch(base, { method: "DELETE" })).status).toBe(405);
  });

  it("answers 405 with Allow GET for HEAD and OPTIONS", async () => {
    for (const method of ["HEAD", "OPTIONS"]) {
      const response = await fetch(`${base}?q=dbt`, { method });
      expect(response.status).toBe(405);
      expect(response.headers.get("allow")).toBe("GET");
    }
  });

  it("answers 400 for an unknown parameter", async () => {
    const response = await fetch(`${base}?nope=1`);
    expect(response.status).toBe(400);
  });

  it("limits by socket address, not by headers a client can set", async () => {
    await services.redis.flushdb();
    await waitForFreshWindow();
    const statuses: number[] = [];
    for (let i = 0; i < 61; i += 1) {
      const headers = { "x-forwarded-for": `203.0.113.${i}`, "x-remote-address": `198.51.100.${i}`, "x-remote-secret": "guess", "x-real-ip": `192.0.2.${i}` };
      statuses.push((await fetch(`${base}?pageSize=1`, { headers })).status);
    }
    expect(statuses.slice(0, 60).every((s) => s === 200)).toBe(true);
    expect(statuses[60]).toBe(429);
  }, 60000);
});
