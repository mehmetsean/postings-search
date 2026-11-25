import { getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import Stripe from "stripe";
import { projectId } from "../accounts/model";
import { configFromEnv, stripeClientOptions } from "./config";
import { assertLocalAdmin } from "./guard";
import type { CheckoutDeps, WebhookDeps } from "./handler";
import type { Db } from "./record";

function adminApp(): App {
  assertLocalAdmin(process.env, projectId);
  process.env.METADATA_SERVER_DETECTION ??= "none";
  return getApps().find((app) => app.name === "billing") ?? initializeApp({ projectId }, "billing");
}

export function webhookDeps(): WebhookDeps {
  const config = configFromEnv(process.env);
  return { secret: config.webhookSecret, now: () => Date.now(), db: () => getFirestore(adminApp()) as unknown as Db };
}

export function checkoutDeps(): CheckoutDeps {
  const config = configFromEnv(process.env);
  const stripe = new Stripe(config.secretKey, stripeClientOptions(config));
  return {
    priceId: config.priceId,
    origin: config.origin,
    verifyToken: async (token) => (await getAuth(adminApp()).verifyIdToken(token)).uid,
    createSession: async ({ uid, origin, priceId }) => {
      const session = await stripe.checkout.sessions.create({
        mode: "subscription",
        client_reference_id: uid,
        line_items: [{ price: priceId, quantity: 1 }],
        success_url: `${origin}/alerts?checkout=success`,
        cancel_url: `${origin}/alerts?checkout=cancel`,
        subscription_data: { metadata: { uid } },
      });
      return session.id;
    },
  };
}
