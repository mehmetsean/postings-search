import Stripe from "stripe";

export const toleranceSeconds = 300;
export const maxBody = 65536;
export const bodyWaitMs = 10000;

export type Verified = { ok: true; event: unknown } | { ok: false; reason: "no header" | "bad signature" | "too old" | "in the future" };

function stampOf(header: string): number | null {
  const stamps = header.split(",").filter((item) => item.split("=")[0] === "t");
  if (stamps.length !== 1) return null;
  const only = /^t=(\d{1,15})$/.exec(stamps.join(""));
  return only === null ? null : Number(only[1]);
}

export function verifyWebhook(body: Uint8Array, header: string | null, secret: string, nowMs: number): Verified {
  if (header === null || header === "") return { ok: false, reason: "no header" };
  try {
    const event = Stripe.webhooks.constructEvent(body, header, secret, toleranceSeconds, undefined, nowMs);
    const stamp = stampOf(header);
    if (stamp === null) return { ok: false, reason: "bad signature" };
    if (stamp - Math.floor(nowMs / 1000) > toleranceSeconds) return { ok: false, reason: "in the future" };
    return { ok: true, event };
  } catch (error) {
    const message = String(error);
    return { ok: false, reason: message.includes("tolerance zone") ? "too old" : "bad signature" };
  }
}
