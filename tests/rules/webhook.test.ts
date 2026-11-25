import { randomUUID } from "node:crypto";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import * as checkoutRoute from "../../src/app/api/stripe/checkout/route";
import * as webhookRoute from "../../src/app/api/stripe/webhook/route";
import { maxBody } from "../../src/lib/billing/webhook";
import { buildEvent, signBody } from "../../src/lib/billing/samples";

process.env.METADATA_SERVER_DETECTION = "none";

const emulator = process.env.FIRESTORE_EMULATOR_HOST;
const project = "demo-postings-search";
const secret = "whsec_local";

if (emulator === undefined) {
  console.warn("Webhook tests skipped: FIRESTORE_EMULATOR_HOST is not set. Run npm run test:rules.");
}

const eventId = () => `evt_${randomUUID().replaceAll("-", "")}`;
const newUid = () => `u${randomUUID().replaceAll("-", "")}`;

function send(body: string, header: string | null): Promise<Response> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (header !== null) headers["stripe-signature"] = header;
  return webhookRoute.POST(new Request("http://127.0.0.1/api/stripe/webhook", { method: "POST", body, headers }));
}

function sendSigned(event: Record<string, unknown>, at: number = Date.now()): Promise<Response> {
  const body = JSON.stringify(event);
  return send(body, signBody(body, secret, at));
}

describe.skipIf(emulator === undefined)("billing webhook on the emulators", () => {
  const db = () => getFirestore(getApps()[0] ?? initializeApp({ projectId: project }));
  const flag = async (uid: string) => (await db().doc(`users/${uid}/entitlements/alerts`).get()).data()?.active;
  const logged = async (id: string) => (await db().doc(`billingEvents/${id}`).get()).exists;

  beforeAll(() => {
    const host = (emulator ?? "").split(":")[0];
    if (host !== "127.0.0.1" && host !== "localhost") throw new Error(`FIRESTORE_EMULATOR_HOST must be 127.0.0.1 or localhost, got ${emulator}`);
    if (!project.startsWith("demo-")) throw new Error(`The project id must start with demo-, got ${project}`);
  });

  let uid = "";
  beforeEach(() => {
    uid = newUid();
  });

  it("sets the entitlement active for a signed completed event and records the event id", async () => {
    const id = eventId();
    const response = await sendSigned(buildEvent("checkout.session.completed", uid, id, 1790000007));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ received: true, result: "applied" });
    expect(await flag(uid)).toBe(true);
    const record = (await db().doc(`billingEvents/${id}`).get()).data();
    expect(record).toMatchObject({ uid, type: "checkout.session.completed", created: 1790000007 });
  });

  it("answers duplicate for a replay of the same event id and changes nothing", async () => {
    const id = eventId();
    const event = buildEvent("checkout.session.completed", uid, id);
    expect((await (await sendSigned(event)).json()) as unknown).toEqual({ received: true, result: "applied" });
    await db().doc(`users/${uid}/entitlements/alerts`).set({ active: false, updatedAt: new Date() });
    expect(await (await sendSigned(event)).json()).toEqual({ received: true, result: "duplicate" });
    expect(await flag(uid)).toBe(false);
  });

  it("applies one of two parallel deliveries of the same event", async () => {
    const event = buildEvent("checkout.session.completed", uid, eventId());
    const answers = await Promise.all([sendSigned(event), sendSigned(event)]);
    const results = (await Promise.all(answers.map((answer) => answer.json()))) as { result: string }[];
    expect(results.map((item) => item.result).sort()).toEqual(["applied", "duplicate"]);
    expect(await flag(uid)).toBe(true);
  });

  it("sets the entitlement inactive when the subscription is deleted", async () => {
    await sendSigned(buildEvent("checkout.session.completed", uid, eventId()));
    expect(await flag(uid)).toBe(true);
    const response = await sendSigned(buildEvent("customer.subscription.deleted", uid, eventId()));
    expect(response.status).toBe(200);
    expect(await flag(uid)).toBe(false);
  });

  it("turns alerts on, off and on again for one user with events built at send time, like the README steps", async () => {
    const results: string[] = [];
    for (const name of ["checkout.session.completed", "customer.subscription.deleted", "checkout.session.completed"] as const) {
      const answer = (await (await sendSigned(buildEvent(name, uid, eventId()))).json()) as { result: string };
      results.push(answer.result);
    }
    expect(results).toEqual(["applied", "applied", "applied"]);
    expect(await flag(uid)).toBe(true);
  });

  it("answers 400 for a wrong secret, no header and a changed body, and writes nothing", async () => {
    const id = eventId();
    const body = JSON.stringify(buildEvent("checkout.session.completed", uid, id));
    for (const header of [signBody(body, "whsec_other", Date.now()), null, signBody(`${body} `, secret, Date.now())]) {
      const response = await send(body, header);
      expect(response.status).toBe(400);
    }
    expect(await flag(uid)).toBeUndefined();
    expect(await logged(id)).toBe(false);
  });

  it("answers 400 for a signature older than 300 seconds, and accepts one 299 seconds old", async () => {
    const old = buildEvent("checkout.session.completed", uid, eventId());
    const response = await sendSigned(old, Date.now() - 301000);
    expect(response.status).toBe(400);
    expect(await response.text()).toBe('{"error":"bad_signature"}');
    expect(await flag(uid)).toBeUndefined();
    expect((await sendSigned(old, Date.now() - 299000)).status).toBe(200);
    expect(await flag(uid)).toBe(true);
  });

  it("answers 400 for a signature more than 300 seconds in the future, and accepts one 299 seconds ahead", async () => {
    const event = buildEvent("checkout.session.completed", uid, eventId());
    const response = await sendSigned(event, Date.now() + 301000);
    expect(response.status).toBe(400);
    expect(await response.text()).toBe('{"error":"bad_signature"}');
    expect(await flag(uid)).toBeUndefined();
    expect((await sendSigned(event, Date.now() + 299000)).status).toBe(200);
  });

  it("keeps the flag off when an older completed event arrives after a newer deleted one", async () => {
    const newer = { ...buildEvent("customer.subscription.deleted", uid, eventId()), created: 1790000200 };
    const olderId = eventId();
    const older = { ...buildEvent("checkout.session.completed", uid, olderId), created: 1790000100 };
    expect(await (await sendSigned(newer)).json()).toEqual({ received: true, result: "applied" });
    expect(await flag(uid)).toBe(false);
    expect(await (await sendSigned(older)).json()).toEqual({ received: true, result: "stale" });
    expect(await flag(uid)).toBe(false);
    expect(await logged(olderId)).toBe(true);
    expect((await db().doc(`billingState/${uid}`).get()).data()).toEqual({ lastCreated: 1790000200 });
  });

  it("answers 413 for a body over the limit, also when it is signed", async () => {
    const body = JSON.stringify({ pad: "x".repeat(maxBody) });
    const response = await send(body, signBody(body, secret, Date.now()));
    expect(response.status).toBe(413);
  });

  it("ignores a live mode event, an unknown uid shape and an unused type, and writes nothing", async () => {
    const liveId = eventId();
    const live = { ...buildEvent("checkout.session.completed", uid, liveId), livemode: true };
    expect(await (await sendSigned(live)).json()).toEqual({ received: true, result: "ignored" });
    const odd = buildEvent("checkout.session.completed", "a/b", eventId());
    expect(await (await sendSigned(odd)).json()).toEqual({ received: true, result: "ignored" });
    expect(await flag(uid)).toBeUndefined();
    expect(await logged(liveId)).toBe(false);
  });

  it("ignores a signed invoice.paid event and writes nothing", async () => {
    const id = eventId();
    const response = await sendSigned(buildEvent("invoice.paid", uid, id));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ received: true, result: "ignored" });
    expect(await flag(uid)).toBeUndefined();
    expect(await logged(id)).toBe(false);
  });

  it("answers 405 with Allow POST for every other method, on both routes", async () => {
    for (const route of [webhookRoute, checkoutRoute]) {
      for (const name of ["GET", "HEAD", "OPTIONS", "PUT", "PATCH", "DELETE"] as const) {
        const response = route[name]();
        expect(response.status).toBe(405);
        expect(response.headers.get("allow")).toBe("POST");
      }
    }
  });

  it("answers 401 from the checkout route for a request with no token", async () => {
    const response = await checkoutRoute.POST(new Request("http://127.0.0.1/api/stripe/checkout", { method: "POST" }));
    expect(response.status).toBe(401);
  });
});
