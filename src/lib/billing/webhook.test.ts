import { createHmac } from "node:crypto";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { signBody } from "./samples";
import { verifyWebhook } from "./webhook";

const secret = "whsec_local";
const now = 1790000000000;
const text = JSON.stringify({ id: "evt_1", object: "event" });
const body = new TextEncoder().encode(text);

function header(stampSeconds: number, payload: string = text, key: string = secret): string {
  const sig = createHmac("sha256", key).update(`${stampSeconds}.${payload}`).digest("hex");
  return `t=${stampSeconds},v1=${sig}`;
}

describe("verifyWebhook", () => {
  const seconds = now / 1000;

  it("accepts a header made by hand with HMAC SHA-256", () => {
    const result = verifyWebhook(body, header(seconds), secret, now);
    expect(result).toEqual({ ok: true, event: { id: "evt_1", object: "event" } });
  });

  it("accepts a header made by the stripe-node test helper", () => {
    expect(verifyWebhook(body, signBody(text, secret, now), secret, now).ok).toBe(true);
  });

  it("rejects a missing or empty header", () => {
    expect(verifyWebhook(body, null, secret, now)).toEqual({ ok: false, reason: "no header" });
    expect(verifyWebhook(body, "", secret, now)).toEqual({ ok: false, reason: "no header" });
  });

  it("rejects a wrong secret, a changed body and a garbage header", () => {
    expect(verifyWebhook(body, header(seconds, text, "whsec_other"), secret, now)).toEqual({ ok: false, reason: "bad signature" });
    expect(verifyWebhook(new TextEncoder().encode(text + " "), header(seconds), secret, now)).toEqual({ ok: false, reason: "bad signature" });
    expect(verifyWebhook(body, "nonsense", secret, now)).toEqual({ ok: false, reason: "bad signature" });
    expect(verifyWebhook(body, `t=${seconds}`, secret, now)).toEqual({ ok: false, reason: "bad signature" });
  });

  it("rejects a stamp older than 300 seconds and accepts exactly 300", () => {
    expect(verifyWebhook(body, header(seconds - 301), secret, now)).toEqual({ ok: false, reason: "too old" });
    expect(verifyWebhook(body, header(seconds - 300), secret, now).ok).toBe(true);
  });

  it("rounds the clock down to whole seconds on the old side: 300.999 seconds is accepted, 301 is not", () => {
    expect(verifyWebhook(body, header(seconds), secret, now + 300999).ok).toBe(true);
    expect(verifyWebhook(body, header(seconds), secret, now + 301000)).toEqual({ ok: false, reason: "too old" });
  });

  it("rejects a stamp more than 300 seconds in the future and accepts exactly 300", () => {
    expect(verifyWebhook(body, header(seconds + 301), secret, now)).toEqual({ ok: false, reason: "in the future" });
    expect(verifyWebhook(body, header(seconds + 300), secret, now).ok).toBe(true);
  });

  it("accepts a stamp 300 seconds ahead of the clock and rejects 300.001 seconds ahead", () => {
    expect(verifyWebhook(body, header(seconds), secret, now - 300000).ok).toBe(true);
    expect(verifyWebhook(body, header(seconds), secret, now - 300001)).toEqual({ ok: false, reason: "in the future" });
  });

  it("rejects a signed header with a second t entry put in front of it", () => {
    const far = header(seconds + 3600);
    expect(verifyWebhook(body, far, secret, now)).toEqual({ ok: false, reason: "in the future" });
    expect(verifyWebhook(body, `t=${seconds},${far}`, secret, now)).toEqual({ ok: false, reason: "bad signature" });
    expect(verifyWebhook(body, `t,${header(seconds)}`, secret, now)).toEqual({ ok: false, reason: "bad signature" });
    expect(verifyWebhook(body, header(seconds).replace(`t=${seconds}`, `t=${seconds}x`), secret, now)).toEqual({ ok: false, reason: "bad signature" });
  });

  it("rejects a valid signature over a body that is not JSON", () => {
    const junk = "not json";
    expect(verifyWebhook(new TextEncoder().encode(junk), header(seconds, junk), secret, now)).toEqual({ ok: false, reason: "bad signature" });
  });
});

describe("verifyWebhook on arbitrary input", () => {
  it("never throws and never accepts a header that was not made with the secret", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary", maxLength: 200 }), fc.uint8Array({ maxLength: 200 }), (header, bytes) => {
        const result = verifyWebhook(bytes, header, secret, now);
        expect(result.ok).toBe(false);
      }),
    );
  });
});
