import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Stripe from "stripe";

const here = path.dirname(fileURLToPath(import.meta.url));
const folder = path.join(here, "..", "..", "..", "data", "stripe-events");

export const sampleNames = ["checkout.session.completed", "customer.subscription.deleted", "invoice.paid"] as const;
export type SampleName = (typeof sampleNames)[number];

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function loadSample(name: SampleName, dir: string = folder): Json {
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(path.join(dir, `${name}.json`))));
  } catch {
    throw new Error(`Sample event ${name} cannot be read`);
  }
  if (!isObject(value) || !isObject(value.data) || !isObject(value.data.object) || value.type !== name) {
    throw new Error(`Sample event ${name} has the wrong shape`);
  }
  return value;
}

export function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

export function buildEvent(name: SampleName, uid: string, eventId: string, created: number = nowSeconds(), dir: string = folder): Json {
  const event = loadSample(name, dir);
  const data = event.data as { object: Json };
  const object = data.object;
  if (name === "checkout.session.completed") object.client_reference_id = uid;
  if (name === "customer.subscription.deleted") object.metadata = { uid };
  return { ...event, id: eventId, created };
}

export function signBody(body: string, secret: string, nowMs: number): string {
  return Stripe.webhooks.generateTestHeaderString({ payload: body, secret, timestamp: Math.floor(nowMs / 1000) });
}

export async function sendEvent(url: string, event: Json, secret: string, nowMs: number = Date.now()): Promise<Response> {
  const body = JSON.stringify(event);
  return fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", "stripe-signature": signBody(body, secret, nowMs) },
    body,
    signal: AbortSignal.timeout(15000),
  });
}
