import Stripe from "stripe";

export const toleranceSeconds = 300;
export const maxBody = 65536;

export type Verified = { ok: true; event: unknown } | { ok: false; reason: "no header" | "bad signature" | "too old" | "in the future" };

export function verifyWebhook(body: Uint8Array, header: string | null, secret: string, nowMs: number): Verified {
  if (header === null || header === "") return { ok: false, reason: "no header" };
  try {
    const event = Stripe.webhooks.constructEvent(body, header, secret, toleranceSeconds, undefined, nowMs);
    const stamp = /(?:^|,)t=(\d{1,15})(?:,|$)/.exec(header);
    if (stamp !== null && Number(stamp[1]) * 1000 - nowMs > toleranceSeconds * 1000) return { ok: false, reason: "in the future" };
    return { ok: true, event };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return { ok: false, reason: message.includes("tolerance zone") ? "too old" : "bad signature" };
  }
}
