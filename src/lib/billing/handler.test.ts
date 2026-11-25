import { describe, expect, it, vi } from "vitest";
import { checkoutWaitMs } from "./client";
import { handleCheckout, handleWebhook, type CheckoutDeps, type WebhookDeps } from "./handler";
import type { Db, Tx } from "./record";
import { buildEvent, signBody } from "./samples";
import { maxBody } from "./webhook";

const secret = "whsec_local";
const now = 1790000000000;
const uid = "alice1";

function memory() {
  const store = new Map<string, unknown>();
  const db: Db = {
    doc: (path) => path,
    runTransaction: async (job) => {
      const writes = new Map<string, unknown>();
      const tx: Tx = {
        get: async (ref) => ({ exists: store.has(ref as string), data: () => store.get(ref as string) }),
        set: (ref, data) => void writes.set(ref as string, data),
      };
      const result = await job(tx);
      for (const [path, data] of writes) store.set(path, data);
      return result;
    },
  };
  return { db, store };
}

function webhookDeps(db: Db): WebhookDeps {
  return { secret, now: () => now, db: () => db };
}

function post(body: string, header: string | null, extra: Record<string, string> = {}): Request {
  const headers: Record<string, string> = { ...extra };
  if (header !== null) headers["stripe-signature"] = header;
  return new Request("http://localhost/api/stripe/webhook", { method: "POST", body, headers });
}

function signed(event: Record<string, unknown>, at: number = now): Request {
  const body = JSON.stringify(event);
  return post(body, signBody(body, secret, at));
}

describe("handleWebhook", () => {
  it("applies a signed completed event, then answers duplicate for the same id", async () => {
    const { db, store } = memory();
    const event = buildEvent("checkout.session.completed", uid, "evt_h1");
    const first = await handleWebhook(signed(event), webhookDeps(db));
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ received: true, result: "applied" });
    expect(store.get(`users/${uid}/entitlements/alerts`)).toMatchObject({ active: true });
    const second = await handleWebhook(signed(event), webhookDeps(db));
    expect(await second.json()).toEqual({ received: true, result: "duplicate" });
  });

  it("sets the flag off for a deleted subscription", async () => {
    const { db, store } = memory();
    await handleWebhook(signed(buildEvent("checkout.session.completed", uid, "evt_h2")), webhookDeps(db));
    await handleWebhook(signed(buildEvent("customer.subscription.deleted", uid, "evt_h3")), webhookDeps(db));
    expect(store.get(`users/${uid}/entitlements/alerts`)).toMatchObject({ active: false });
  });

  it("answers 400 with no reason for a missing, wrong, old or future signature, and logs the reason without the body", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { db, store } = memory();
    const event = buildEvent("checkout.session.completed", uid, "evt_h4");
    const body = JSON.stringify(event);
    const cases: [string | null, string][] = [
      [null, "no header"],
      [signBody(body, "whsec_other", now), "bad signature"],
      [signBody(body, secret, now - 301000), "too old"],
      [signBody(body, secret, now + 301000), "in the future"],
    ];
    for (const [header, reason] of cases) {
      const response = await handleWebhook(post(body, header), webhookDeps(db));
      expect(response.status).toBe(400);
      expect(await response.text()).toBe('{"error":"bad_signature"}');
      expect(spy).toHaveBeenLastCalledWith("Billing webhook rejected:", reason);
    }
    expect(JSON.stringify(spy.mock.calls)).not.toContain("evt_h4");
    expect(store.size).toBe(0);
    spy.mockRestore();
  });

  it("answers 413 for a body over the limit, by header and by size", async () => {
    const { db } = memory();
    const big = "x".repeat(maxBody + 1);
    const byHeader = await handleWebhook(post("{}", null, { "content-length": String(maxBody + 1) }), webhookDeps(db));
    expect(byHeader.status).toBe(413);
    const bySize = await handleWebhook(post(big, signBody(big, secret, now)), webhookDeps(db));
    expect(bySize.status).toBe(413);
    const exact = "x".repeat(maxBody);
    const atLimit = await handleWebhook(post(exact, signBody(exact, secret, now)), webhookDeps(db));
    expect(atLimit.status).toBe(400);
  });

  it("answers 413 for a stream with no Content-Length as soon as it passes the limit, without reading all of it", async () => {
    const { db } = memory();
    let pulls = 0;
    const chunk = new Uint8Array(maxBody / 4);
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        if (pulls > 1000) controller.close();
        else controller.enqueue(chunk);
      },
    });
    const request = new Request("http://localhost/api/stripe/webhook", { method: "POST", body, duplex: "half" } as RequestInit);
    expect(request.headers.get("content-length")).toBeNull();
    const response = await handleWebhook(request, webhookDeps(db));
    expect(response.status).toBe(413);
    expect(pulls).toBeLessThan(10);
  });

  it("answers 413 at once for a too large stream whose cancel never finishes", async () => {
    vi.useFakeTimers();
    const { db } = memory();
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(maxBody + 1));
      },
      cancel() {
        cancelled = true;
        return new Promise<void>(() => undefined);
      },
    });
    const request = new Request("http://localhost/api/stripe/webhook", { method: "POST", body, duplex: "half" } as RequestInit);
    let answer: Response | null = null;
    void handleWebhook(request, webhookDeps(db)).then((response) => {
      answer = response;
    });
    await vi.advanceTimersByTimeAsync(100);
    const done = answer as Response | null;
    expect(done?.status).toBe(413);
    expect(cancelled).toBe(true);
    vi.useRealTimers();
  });

  it("answers 408 at 10 seconds for a body stream that never sends and never ends, and cancels it", async () => {
    vi.useFakeTimers();
    const { db, store } = memory();
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      cancel() {
        cancelled = true;
      },
    });
    const request = new Request("http://localhost/api/stripe/webhook", { method: "POST", body, duplex: "half" } as RequestInit);
    let answer: Response | null = null;
    void handleWebhook(request, webhookDeps(db)).then((response) => {
      answer = response;
    });
    await vi.advanceTimersByTimeAsync(9999);
    expect(answer).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    const done = answer as Response | null;
    expect(done?.status).toBe(408);
    expect(await done?.json()).toEqual({ error: "too_slow" });
    expect(cancelled).toBe(true);
    expect(store.size).toBe(0);
    vi.useRealTimers();
  });

  it("reads a slow body that ends at 9.998 seconds, and answers within 20 seconds when the write then hangs", async () => {
    vi.useFakeTimers();
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const text = JSON.stringify(buildEvent("checkout.session.completed", uid, "evt_h11"));
    const half = Math.floor(text.length / 2);
    const parts = [text.slice(0, half), text.slice(half)].map((part) => new TextEncoder().encode(part));
    function slowRequest(): Request {
      let step = 0;
      const body = new ReadableStream<Uint8Array>({
        async pull(controller) {
          await new Promise((done) => setTimeout(done, 4999));
          controller.enqueue(parts[step] ?? new Uint8Array());
          step += 1;
          if (step === parts.length) controller.close();
        },
      });
      return new Request("http://localhost/api/stripe/webhook", { method: "POST", body, duplex: "half", headers: { "stripe-signature": signBody(text, secret, now) } } as RequestInit);
    }
    const { db, store } = memory();
    const good = handleWebhook(slowRequest(), webhookDeps(db));
    await vi.advanceTimersByTimeAsync(9998);
    expect(await (await good).json()).toEqual({ received: true, result: "applied" });
    expect(store.get(`users/${uid}/entitlements/alerts`)).toMatchObject({ active: true });
    const hung: Db = { doc: (path) => path, runTransaction: () => new Promise(() => {}) };
    let answer: Response | null = null;
    void handleWebhook(slowRequest(), webhookDeps(hung)).then((response) => {
      answer = response;
    });
    await vi.advanceTimersByTimeAsync(19997);
    expect(answer).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect((answer as Response | null)?.status).toBe(500);
    spy.mockRestore();
    vi.useRealTimers();
  });

  it("answers 400 for a body stream that fails", async () => {
    const { db } = memory();
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new Error("broken"));
      },
    });
    const request = new Request("http://localhost/api/stripe/webhook", { method: "POST", body, duplex: "half" } as RequestInit);
    const response = await handleWebhook(request, webhookDeps(db));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "bad_body" });
  });

  it("answers 400 for a Content-Length that is not a plain number, and 413 for a huge one", async () => {
    const { db } = memory();
    for (const length of ["abc", "-1", "1e3", "", "0x10", "9".repeat(16)]) {
      const response = await handleWebhook(post("{}", null, { "content-length": length }), webhookDeps(db));
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: "bad_length" });
    }
    expect((await handleWebhook(post("{}", null, { "content-length": "9".repeat(15) }), webhookDeps(db))).status).toBe(413);
  });

  it("answers 400 for an empty body with a good length of zero", async () => {
    const { db } = memory();
    const response = await handleWebhook(new Request("http://localhost/api/stripe/webhook", { method: "POST" }), webhookDeps(db));
    expect(response.status).toBe(400);
  });

  it("ignores a live mode event and a type it does not use, without writing", async () => {
    const { db, store } = memory();
    const live = { ...buildEvent("checkout.session.completed", uid, "evt_h5"), livemode: true };
    expect(await (await handleWebhook(signed(live), webhookDeps(db))).json()).toEqual({ received: true, result: "ignored" });
    const other = await handleWebhook(signed(buildEvent("invoice.paid", uid, "evt_h6")), webhookDeps(db));
    expect(await other.json()).toEqual({ received: true, result: "ignored" });
    expect(store.size).toBe(0);
  });

  it("answers 400 for a signed body that is not an event", async () => {
    const { db } = memory();
    const response = await handleWebhook(signed({ id: "nope" }), webhookDeps(db));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "bad_event" });
  });

  it("answers 500 with no detail when the database fails", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const db: Db = { doc: (path) => path, runTransaction: async () => Promise.reject(new Error("secret detail")) };
    const response = await handleWebhook(signed(buildEvent("checkout.session.completed", uid, "evt_h7")), webhookDeps(db));
    expect(response.status).toBe(500);
    expect(await response.text()).toBe('{"error":"internal"}');
    spy.mockRestore();
  });

  it("logs a thrown value that is not an Error as unknown", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const db: Db = { doc: (path) => path, runTransaction: async () => Promise.reject("text") };
    const response = await handleWebhook(signed(buildEvent("checkout.session.completed", uid, "evt_h9")), webhookDeps(db));
    expect(response.status).toBe(500);
    expect(spy).toHaveBeenLastCalledWith("Billing webhook failed:", "unknown");
    spy.mockRestore();
  });

  it("answers 500 when the database does not answer in time", async () => {
    vi.useFakeTimers();
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const db: Db = { doc: (path) => path, runTransaction: () => new Promise(() => {}) };
    const pending = handleWebhook(signed(buildEvent("checkout.session.completed", uid, "evt_h8")), webhookDeps(db));
    await vi.advanceTimersByTimeAsync(10000);
    expect((await pending).status).toBe(500);
    spy.mockRestore();
    vi.useRealTimers();
  });

  it("answers 500 when the write is late, and a retry after the late write lands answers duplicate", async () => {
    vi.useFakeTimers();
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { db, store } = memory();
    let calls = 0;
    const late: Db = {
      doc: db.doc,
      runTransaction: async (job) => {
        calls += 1;
        if (calls === 1) await new Promise((done) => setTimeout(done, 12000));
        return db.runTransaction(job);
      },
    };
    const event = buildEvent("checkout.session.completed", uid, "evt_h10");
    const pending = handleWebhook(signed(event), webhookDeps(late));
    await vi.advanceTimersByTimeAsync(10000);
    expect((await pending).status).toBe(500);
    expect(store.size).toBe(0);
    await vi.advanceTimersByTimeAsync(2000);
    expect(store.get(`users/${uid}/entitlements/alerts`)).toMatchObject({ active: true });
    const retry = await handleWebhook(signed(event), webhookDeps(late));
    expect(await retry.json()).toEqual({ received: true, result: "duplicate" });
    spy.mockRestore();
    vi.useRealTimers();
  });
});

function checkoutDeps(patch: Partial<CheckoutDeps> = {}): CheckoutDeps {
  return {
    priceId: "price_demo_alerts",
    origin: "http://127.0.0.1:3100",
    verifyToken: vi.fn(async () => uid),
    createSession: vi.fn(async () => "cs_test_abc123"),
    ...patch,
  };
}

function checkout(auth: string | null): Request {
  const headers: Record<string, string> = {};
  if (auth !== null) headers.authorization = auth;
  return new Request("http://localhost:3100/api/stripe/checkout", { method: "POST", headers });
}

describe("handleCheckout", () => {
  it("makes a session for the verified uid and returns a local success path", async () => {
    const deps = checkoutDeps();
    const response = await handleCheckout(checkout("Bearer tok1"), deps);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ url: "/alerts?checkout=success&session=cs_test_abc123" });
    expect(deps.verifyToken).toHaveBeenCalledWith("tok1");
    expect(deps.createSession).toHaveBeenCalledWith({ uid, origin: "http://127.0.0.1:3100", priceId: "price_demo_alerts" });
  });

  it("uses the configured origin and ignores the Host of the request", async () => {
    const deps = checkoutDeps();
    const request = new Request("http://evil.example/api/stripe/checkout", { method: "POST", headers: { authorization: "Bearer tok1", host: "evil.example" } });
    await handleCheckout(request, deps);
    expect(deps.createSession).toHaveBeenCalledWith({ uid, origin: "http://127.0.0.1:3100", priceId: "price_demo_alerts" });
  });

  it("answers 401 for a missing, malformed or rejected token, and makes no session", async () => {
    const deps = checkoutDeps({ verifyToken: vi.fn(async () => Promise.reject(new Error("bad"))) });
    for (const header of [null, "", "Basic abc", "Bearer ", "Bearer a b", `Bearer ${"x".repeat(4097)}`, "Bearer tok1"]) {
      expect((await handleCheckout(checkout(header), deps)).status).toBe(401);
    }
    expect(deps.createSession).not.toHaveBeenCalled();
  });

  it("answers 401 when the token check does not answer in time", async () => {
    vi.useFakeTimers();
    const deps = checkoutDeps({ verifyToken: () => new Promise(() => {}) });
    const pending = handleCheckout(checkout("Bearer tok1"), deps);
    await vi.advanceTimersByTimeAsync(10000);
    expect((await pending).status).toBe(401);
    vi.useRealTimers();
  });

  it("answers 502 when the session fails, times out or has an odd id", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const textual = checkoutDeps({ createSession: vi.fn(async () => Promise.reject("text")) });
    expect((await handleCheckout(checkout("Bearer tok1"), textual)).status).toBe(502);
    expect(spy).toHaveBeenLastCalledWith("Checkout failed:", "unknown");
    const failing = checkoutDeps({ createSession: vi.fn(async () => Promise.reject(new Error("down"))) });
    expect((await handleCheckout(checkout("Bearer tok1"), failing)).status).toBe(502);
    const odd = checkoutDeps({ createSession: vi.fn(async () => "x/../y") });
    const response = await handleCheckout(checkout("Bearer tok1"), odd);
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "checkout_unavailable" });
    vi.useFakeTimers();
    const slow = checkoutDeps({ createSession: () => new Promise(() => {}) });
    const pending = handleCheckout(checkout("Bearer tok1"), slow);
    await vi.advanceTimersByTimeAsync(5000);
    expect((await pending).status).toBe(502);
    vi.useRealTimers();
    spy.mockRestore();
  });

  it("answers within 15 seconds when the token check takes 9.999 seconds and the session never answers, before the page stops waiting", async () => {
    vi.useFakeTimers();
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const verifyToken = () => new Promise<string>((done) => setTimeout(() => done(uid), 9999));
    const deps = checkoutDeps({ verifyToken, createSession: () => new Promise(() => {}) });
    let answer: Response | null = null;
    void handleCheckout(checkout("Bearer tok1"), deps).then((response) => {
      answer = response;
    });
    await vi.advanceTimersByTimeAsync(14998);
    expect(answer).toBeNull();
    await vi.advanceTimersByTimeAsync(2);
    expect((answer as Response | null)?.status).toBe(502);
    expect(15000).toBeLessThan(checkoutWaitMs);
    expect(spy).toHaveBeenLastCalledWith("Checkout failed:", "timeout");
    spy.mockRestore();
    vi.useRealTimers();
  });
});
