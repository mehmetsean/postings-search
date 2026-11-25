import fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import { checkoutMessages, startCheckout } from "./client";

const good = "/alerts?checkout=success&session=cs_test_abc123";

function reply(status: number, body: unknown): typeof fetch {
  return (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;
}

afterEach(() => vi.useRealTimers());

describe("startCheckout", () => {
  it("posts the token and returns the success path", async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    const fetcher = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response(JSON.stringify({ url: good }));
    }) as typeof fetch;
    expect(await startCheckout("tok1", fetcher)).toEqual({ ok: true, url: good });
    const call = seen as unknown as { url: string; init: RequestInit };
    expect(call.url).toBe("/api/stripe/checkout");
    expect(call.init.method).toBe("POST");
    expect(call.init.headers).toEqual({ authorization: "Bearer tok1" });
  });

  it("maps 401, 502 and other statuses to plain messages", async () => {
    expect(await startCheckout("t", reply(401, {}))).toEqual({ ok: false, message: checkoutMessages.signIn });
    expect(await startCheckout("t", reply(502, {}))).toEqual({ ok: false, message: checkoutMessages.unavailable });
    expect(await startCheckout("t", reply(500, {}))).toEqual({ ok: false, message: checkoutMessages.failed });
    expect(await startCheckout("t", reply(429, {}))).toEqual({ ok: false, message: checkoutMessages.failed });
  });

  it("refuses an answer with a wrong or missing url", async () => {
    for (const body of [{}, { url: 5 }, { url: "https://example.test/pay" }, { url: "/alerts?checkout=success" }, { url: "//example.test" }, { url: `${good}&x=1` }, null, "text"]) {
      expect(await startCheckout("t", reply(200, body))).toEqual({ ok: false, message: checkoutMessages.failed });
    }
  });

  it("fails cleanly when the answer is not JSON or the network fails", async () => {
    const notJson = (async () => new Response("<html>", { status: 200 })) as typeof fetch;
    expect(await startCheckout("t", notJson)).toEqual({ ok: false, message: checkoutMessages.failed });
    const down = (async () => Promise.reject(new TypeError("fetch failed"))) as typeof fetch;
    expect(await startCheckout("t", down)).toEqual({ ok: false, message: checkoutMessages.failed });
  });

  it("aborts after the wait and says there was no answer, and not one millisecond before", async () => {
    vi.useFakeTimers();
    const hangs = ((_url: string, init: RequestInit) =>
      new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(new Error("aborted"))))) as unknown as typeof fetch;
    const pending = startCheckout("t", hangs, 20000);
    let done = false;
    void pending.then(() => (done = true));
    await vi.advanceTimersByTimeAsync(19999);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toEqual({ ok: false, message: checkoutMessages.noAnswer });
  });

  it("only accepts a url from the success pattern, for any text", async () => {
    await fc.assert(
      fc.asyncProperty(fc.string({ unit: "binary", maxLength: 300 }), async (url) => {
        const result = await startCheckout("t", reply(200, { url }));
        if (result.ok) expect(result.url).toMatch(/^\/alerts\?checkout=success&session=cs_[A-Za-z0-9_]{1,200}$/);
      }),
    );
  });
});
