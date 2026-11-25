import { createHmac } from "node:crypto";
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

  it("rejects a stamp more than 300 seconds in the future and accepts exactly 300", () => {
    expect(verifyWebhook(body, header(seconds + 301), secret, now)).toEqual({ ok: false, reason: "in the future" });
    expect(verifyWebhook(body, header(seconds + 300), secret, now).ok).toBe(true);
  });

  it("rejects a valid signature over a body that is not JSON", () => {
    const junk = "not json";
    expect(verifyWebhook(new TextEncoder().encode(junk), header(seconds, junk), secret, now)).toEqual({ ok: false, reason: "bad signature" });
  });
});
