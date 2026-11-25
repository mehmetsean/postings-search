import { withTimeout } from "../accounts/timeout";
import { stripeWaitMs } from "./config";
import { mapEvent } from "./events";
import { applyAction, type Db } from "./record";
import { maxBody, verifyWebhook } from "./webhook";

export type WebhookDeps = { secret: string; now: () => number; db: () => Db };

function reply(status: number, body: Record<string, string | boolean>): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

type Body = { bytes: Uint8Array } | { status: 400 | 413 };

async function readBody(request: Request): Promise<Body> {
  const length = request.headers.get("content-length");
  if (length !== null && !/^[0-9]{1,15}$/.test(length)) return { status: 400 };
  if (Number(length ?? 0) > maxBody) return { status: 413 };
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (reader !== undefined) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBody) {
      await reader.cancel();
      return { status: 413 };
    }
    chunks.push(value);
  }
  return { bytes: new Uint8Array(Buffer.concat(chunks)) };
}

export async function handleWebhook(request: Request, deps: WebhookDeps): Promise<Response> {
  const body = await readBody(request);
  if ("status" in body) return reply(body.status, { error: body.status === 413 ? "too_large" : "bad_length" });
  const checked = verifyWebhook(body.bytes, request.headers.get("stripe-signature"), deps.secret, deps.now());
  if (!checked.ok) {
    console.error("Billing webhook rejected:", checked.reason);
    return reply(400, { error: "bad_signature" });
  }
  const action = mapEvent(checked.event);
  if (action.kind === "invalid") return reply(400, { error: "bad_event" });
  if (action.kind === "ignore") return reply(200, { received: true, result: "ignored" });
  try {
    const result = await withTimeout(applyAction(deps.db(), action, new Date(deps.now())));
    return reply(200, { received: true, result });
  } catch (error) {
    console.error("Billing webhook failed:", error instanceof Error ? error.message : "unknown");
    return reply(500, { error: "internal" });
  }
}

export type CheckoutInput = { uid: string; origin: string; priceId: string };

export type CheckoutDeps = {
  priceId: string;
  origin: string;
  verifyToken: (token: string) => Promise<string>;
  createSession: (input: CheckoutInput) => Promise<string>;
};

const sessionId = /^cs_[A-Za-z0-9_]{1,200}$/;

export async function handleCheckout(request: Request, deps: CheckoutDeps): Promise<Response> {
  const token = /^Bearer (\S{1,4096})$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (token === undefined) return reply(401, { error: "sign_in" });
  let uid: string;
  try {
    uid = await withTimeout(deps.verifyToken(token));
  } catch {
    return reply(401, { error: "sign_in" });
  }
  try {
    const id = await withTimeout(deps.createSession({ uid, origin: deps.origin, priceId: deps.priceId }), stripeWaitMs);
    if (!sessionId.test(id)) return reply(502, { error: "checkout_unavailable" });
    return reply(200, { url: `/alerts?checkout=success&session=${id}` });
  } catch (error) {
    console.error("Checkout failed:", error instanceof Error ? error.message : "unknown");
    return reply(502, { error: "checkout_unavailable" });
  }
}
