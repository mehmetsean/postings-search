import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { demoTimeoutMs, loadDemoPostings } from "./demo";

afterEach(() => vi.unstubAllGlobals());

describe("loadDemoPostings", () => {
  it("reads the demo file under the base path and validates it", async () => {
    const seen: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      seen.push(url);
      return new Response(readFileSync("data/fixture/postings.json", "utf8"));
    });
    const list = await loadDemoPostings("/base");
    expect(seen).toEqual(["/base/demo/postings.json"]);
    expect(list).toHaveLength(24);
  });

  it("fails with a clean message when the file is missing", async () => {
    vi.stubGlobal("fetch", async () => new Response("no", { status: 404 }));
    await expect(loadDemoPostings("")).rejects.toThrow("Demo file not found");
  });

  it("fails when the file has the wrong shape", async () => {
    vi.stubGlobal("fetch", async () => new Response('{"a":1}'));
    await expect(loadDemoPostings("")).rejects.toThrow("Postings must be a JSON array");
  });

  it("passes a signal that ends the wait after the timeout", async () => {
    let signal: AbortSignal | undefined;
    vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) => {
      signal = init?.signal ?? undefined;
      return new Response("[]");
    });
    await loadDemoPostings("").catch(() => undefined);
    expect(signal).toBeDefined();
    expect(signal?.aborted).toBe(false);
    expect(demoTimeoutMs).toBe(10000);
  });
});
