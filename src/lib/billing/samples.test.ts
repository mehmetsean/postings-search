import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { buildEvent, loadSample, sampleNames, sendEvent, signBody } from "./samples";

const dir = mkdtempSync(path.join(process.env.TZ_SCRATCH ?? os.tmpdir(), "samples-test-"));

function temp(name: string, content: string | Uint8Array): void {
  writeFileSync(path.join(dir, `${name}.json`), content);
}

describe("loadSample", () => {
  it("reads every sample file and each type matches its file name", () => {
    const files = readdirSync(path.join(__dirname, "..", "..", "..", "data", "stripe-events")).map((file) => file.replace(/\.json$/, ""));
    expect(files.length).toBeGreaterThan(0);
    expect(files.sort()).toEqual([...sampleNames].sort());
    for (const name of sampleNames) {
      const event = loadSample(name);
      expect(event.type).toBe(name);
      expect(event.livemode).toBe(false);
      expect(String(event.id)).toMatch(/^evt_local_/);
    }
  });

  it("gives clean errors for a missing file, bad JSON, bad bytes and a wrong shape", () => {
    expect(() => loadSample("invoice.paid", dir)).toThrow("Sample event invoice.paid cannot be read");
    temp("invoice.paid", "{");
    expect(() => loadSample("invoice.paid", dir)).toThrow("Sample event invoice.paid cannot be read");
    temp("invoice.paid", new Uint8Array([0xff, 0xfe]));
    expect(() => loadSample("invoice.paid", dir)).toThrow("Sample event invoice.paid cannot be read");
    for (const text of ["[]", "{}", '{"type":"invoice.paid","data":[]}', '{"type":"invoice.paid","data":{"object":1}}', '{"type":"other","data":{"object":{}}}']) {
      temp("invoice.paid", text);
      expect(() => loadSample("invoice.paid", dir)).toThrow("Sample event invoice.paid has the wrong shape");
    }
  });
});

describe("buildEvent", () => {
  it("sets the uid and the id without changing the file contents", () => {
    const first = buildEvent("checkout.session.completed", "alice1", "evt_x1") as { id: string; data: { object: { client_reference_id: string } } };
    expect(first.id).toBe("evt_x1");
    expect(first.data.object.client_reference_id).toBe("alice1");
    const second = buildEvent("checkout.session.completed", "bob2", "evt_x2") as { data: { object: { client_reference_id: string } } };
    expect(second.data.object.client_reference_id).toBe("bob2");
    expect((loadSample("checkout.session.completed").data as { object: { client_reference_id: string } }).object.client_reference_id).toBe("demouser0000000000000000001");
  });
});

describe("buildEvent created time", () => {
  it("stamps the current time in whole seconds, so a later send is never older than an earlier one", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(1800000000999);
      const first = buildEvent("customer.subscription.deleted", "alice1", "evt_c1");
      vi.setSystemTime(1800000001000);
      const second = buildEvent("checkout.session.completed", "alice1", "evt_c2");
      expect(first.created).toBe(1800000000);
      expect(second.created).toBe(1800000001);
    } finally {
      vi.useRealTimers();
    }
    expect(loadSample("customer.subscription.deleted").created).toBe(1790000100);
  });

  it("takes a created time given by the caller", () => {
    expect(buildEvent("checkout.session.completed", "alice1", "evt_c3", 42).created).toBe(42);
  });
});

describe("signBody", () => {
  it("makes a t and v1 header for the given time", () => {
    expect(signBody("{}", "whsec_local", 1790000000999)).toMatch(/^t=1790000000,v1=[0-9a-f]{64}$/);
  });
});

describe("sendEvent", () => {
  it("posts the signed body", async () => {
    const real = globalThis.fetch;
    let seen: { url: string; init: RequestInit } | null = null;
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response("{}");
    }) as typeof fetch;
    try {
      const response = await sendEvent("http://127.0.0.1:1/x", { id: "evt_1" }, "whsec_local", 1790000000000);
      expect(response.status).toBe(200);
    } finally {
      globalThis.fetch = real;
    }
    const call = seen as unknown as { url: string; init: RequestInit };
    expect(call.url).toBe("http://127.0.0.1:1/x");
    expect(call.init.body).toBe('{"id":"evt_1"}');
    expect((call.init.headers as Record<string, string>)["stripe-signature"]).toBe(signBody('{"id":"evt_1"}', "whsec_local", 1790000000000));
  });
});
