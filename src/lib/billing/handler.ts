import { withTimeout } from "../accounts/timeout";
import { mapEvent } from "./events";
import { applyAction, type Db } from "./record";
import { maxBody, verifyWebhook } from "./webhook";

export type WebhookDeps = { secret: string; now: () => number; db: () => Db };

function reply(status: number, body: Record<string, string | boolean>): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

async function readBody(request: Request): Promise<Uint8Array | null> {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > maxBody) return null;
  const bytes = new Uint8Array(await request.arrayBuffer());
  return bytes.byteLength > maxBody ? null : bytes;
}

export async function handleWebhook(request: Request, deps: WebhookDeps): Promise<Response> {
  const body = await readBody(request);
  if (body === null) return reply(413, { error: "too_large" });
  const checked = verifyWebhook(body, request.headers.get("stripe-signature"), deps.secret, deps.now());
  if (!checked.ok) return reply(400, { error: "bad_signature", reason: checked.reason });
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
    const id = await withTimeout(deps.createSession({ uid, origin: new URL(request.url).origin, priceId: deps.priceId }));
    if (!sessionId.test(id)) return reply(502, { error: "checkout_unavailable" });
    return reply(200, { url: `/alerts?checkout=success&session=${id}` });
  } catch (error) {
    console.error("Checkout failed:", error instanceof Error ? error.message : "unknown");
    return reply(502, { error: "checkout_unavailable" });
  }
}
