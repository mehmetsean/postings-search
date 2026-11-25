import { describe, expect, it } from "vitest";
import { configFromEnv, readBillingConfig } from "./config";

describe("readBillingConfig", () => {
  it("uses the local defaults", () => {
    expect(readBillingConfig({})).toEqual({ stripePort: 12111, secretKey: "sk_test_local", webhookSecret: "whsec_local", priceId: "price_demo_alerts" });
  });

  it("treats empty values as unset", () => {
    expect(readBillingConfig({ port: "", key: "", secret: "", price: "" }).stripePort).toBe(12111);
  });

  it("reads a port, a longer local key and a price id", () => {
    const config = readBillingConfig({ port: "22111", key: "sk_test_local_ci", secret: "whsec_local_ci", price: "price_x" });
    expect(config).toEqual({ stripePort: 22111, secretKey: "sk_test_local_ci", webhookSecret: "whsec_local_ci", priceId: "price_x" });
  });

  it("rejects a port that is 0, has a leading zero, is too big or is not a number", () => {
    for (const port of ["0", "012", "65536", "1e3", "-1", "12 1", "abc"]) {
      expect(() => readBillingConfig({ port })).toThrow("STRIPE_MOCK_PORT must be a port number");
    }
  });

  it("accepts the largest port", () => {
    expect(readBillingConfig({ port: "65535" }).stripePort).toBe(65535);
  });

  it("rejects a key or secret that is not a local test value", () => {
    const real = ["sk", "live", "abc123"].join("_");
    expect(() => readBillingConfig({ key: real })).toThrow("STRIPE_SECRET_KEY must start with sk_test_local");
    expect(() => readBillingConfig({ key: "sk_test_localx!" })).toThrow("STRIPE_SECRET_KEY must start with sk_test_local");
    expect(() => readBillingConfig({ secret: "whsec_abc" })).toThrow("STRIPE_WEBHOOK_SECRET must start with whsec_local");
  });

  it("rejects a bad price id", () => {
    expect(() => readBillingConfig({ price: "prod_x" })).toThrow("STRIPE_PRICE_ID must look like price_ and a short name");
    expect(() => readBillingConfig({ price: "price_" + "x".repeat(65) })).toThrow("STRIPE_PRICE_ID");
  });
});

describe("configFromEnv", () => {
  it("maps the four variables", () => {
    expect(configFromEnv({ STRIPE_MOCK_PORT: "5", STRIPE_PRICE_ID: "price_a" })).toMatchObject({ stripePort: 5, priceId: "price_a" });
  });
});
