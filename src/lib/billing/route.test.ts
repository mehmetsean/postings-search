import { afterEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ config: {} as null | object }));
vi.mock("../accounts/config", () => ({
  get config() {
    return m.config;
  },
}));

import { notAllowed, offResponse, run } from "./route";

afterEach(() => {
  m.config = {};
  vi.restoreAllMocks();
});

describe("route helpers", () => {
  it("answers 404 and skips the job when accounts are off, for every method", async () => {
    m.config = null;
    const job = vi.fn(async () => new Response("x"));
    expect((await run(job)).status).toBe(404);
    expect(job).not.toHaveBeenCalled();
    expect(notAllowed().status).toBe(404);
    expect(offResponse()?.status).toBe(404);
  });

  it("runs the job when accounts are on, and answers 405 with Allow POST for other methods", async () => {
    const response = await run(async () => new Response("ok", { status: 201 }));
    expect(response.status).toBe(201);
    expect(offResponse()).toBeNull();
    expect(notAllowed().status).toBe(405);
    expect(notAllowed().headers.get("allow")).toBe("POST");
  });

  it("answers 500 with no detail when the job throws", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await run(async () => Promise.reject(new Error("secret detail")));
    expect(response.status).toBe(500);
    expect(await response.text()).toBe('{"error":"internal"}');
    await run(async () => Promise.reject("text"));
    expect(spy).toHaveBeenLastCalledWith("Billing setup failed:", "unknown");
  });
});
