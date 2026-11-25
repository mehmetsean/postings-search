import type { Env } from "./guard";

export type BillingConfig = { stripePort: number; secretKey: string; webhookSecret: string; priceId: string; origin: string };

type Raw = { port?: string; key?: string; secret?: string; price?: string; origin?: string };

export const defaults = { port: 12111, key: "sk_test_local", secret: "whsec_local", price: "price_demo_alerts", origin: "http://127.0.0.1:3000" } as const;

function given(value: string | undefined): string | undefined {
  return value === undefined || value === "" ? undefined : value;
}

function readPort(raw: string | undefined): number {
  const text = given(raw);
  if (text === undefined) return defaults.port;
  if (!/^[1-9][0-9]{0,4}$/.test(text) || Number(text) > 65535) throw new Error("STRIPE_MOCK_PORT must be a port number");
  return Number(text);
}

function readOrigin(raw: string | undefined): string {
  const text = given(raw) ?? defaults.origin;
  const match = /^http:\/\/(?:127\.0\.0\.1|localhost):([1-9][0-9]{0,4})$/.exec(text);
  if (match === null || Number(match[1]) > 65535) throw new Error("APP_ORIGIN must be http://127.0.0.1 or http://localhost with a port");
  return text;
}

export const stripeWaitMs = 5000;

export function stripeClientOptions(config: BillingConfig) {
  return { host: "127.0.0.1", port: config.stripePort, protocol: "http", timeout: stripeWaitMs, maxNetworkRetries: 0 } as const;
}

export function readBillingConfig(raw: Raw): BillingConfig {
  const secretKey = given(raw.key) ?? defaults.key;
  const webhookSecret = given(raw.secret) ?? defaults.secret;
  const priceId = given(raw.price) ?? defaults.price;
  if (!/^sk_test_local[A-Za-z0-9_]*$/.test(secretKey)) throw new Error("STRIPE_SECRET_KEY must start with sk_test_local");
  if (!/^whsec_local[A-Za-z0-9_]*$/.test(webhookSecret)) throw new Error("STRIPE_WEBHOOK_SECRET must start with whsec_local");
  if (!/^price_[A-Za-z0-9_]{1,64}$/.test(priceId)) throw new Error("STRIPE_PRICE_ID must look like price_ and a short name");
  return { stripePort: readPort(raw.port), secretKey, webhookSecret, priceId, origin: readOrigin(raw.origin) };
}

export function configFromEnv(env: Env): BillingConfig {
  return readBillingConfig({
    port: env.STRIPE_MOCK_PORT,
    key: env.STRIPE_SECRET_KEY,
    secret: env.STRIPE_WEBHOOK_SECRET,
    price: env.STRIPE_PRICE_ID,
    origin: env.APP_ORIGIN,
  });
}
