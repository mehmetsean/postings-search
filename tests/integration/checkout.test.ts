import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { handleCheckout } from "../../src/lib/billing/handler";
import { checkoutDeps } from "../../src/lib/billing/services";

const port = process.env.STRIPE_MOCK_PORT;

if (port === undefined || port === "") {
  console.warn("Checkout tests skipped: STRIPE_MOCK_PORT is not set. Run npm run services:up, then npm run check.");
}

async function waitForMock(): Promise<void> {
  for (let i = 0; i < 20; i++) {
    try {
      await fetch(`http://127.0.0.1:${port}/v1/checkout/sessions`, { headers: { authorization: "Bearer sk_test_local" } });
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  throw new Error(`stripe-mock does not answer on port ${port}`);
}

afterEach(() => vi.unstubAllEnvs());

describe.skipIf(port === undefined || port === "")("checkout through stripe-mock", () => {
  beforeAll(waitForMock, 15000);

  it("makes a session whose id has the Stripe shape", async () => {
    const id = await checkoutDeps().createSession({ uid: "alice1", origin: "http://127.0.0.1:3100", priceId: "price_demo_alerts" });
    expect(id).toMatch(/^cs_(test_)?[A-Za-z0-9_]{6,200}$/);
  });

  it("answers the route logic with a local success path for a verified user", async () => {
    const deps = { ...checkoutDeps(), verifyToken: async () => "alice1" };
    const response = await handleCheckout(new Request("http://127.0.0.1:3100/api/stripe/checkout", { method: "POST", headers: { authorization: "Bearer tok" } }), deps);
    expect(response.status).toBe(200);
    const body = (await response.json()) as { url: string };
    expect(body.url).toMatch(/^\/alerts\?checkout=success&session=cs_(test_)?[A-Za-z0-9_]{6,200}$/);
  });

  it("answers 502 quickly when nothing listens on the stripe port", async () => {
    vi.stubEnv("STRIPE_MOCK_PORT", "1");
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const deps = { ...checkoutDeps(), verifyToken: async () => "alice1" };
    const started = Date.now();
    const response = await handleCheckout(new Request("http://127.0.0.1:3100/api/stripe/checkout", { method: "POST", headers: { authorization: "Bearer tok" } }), deps);
    expect(response.status).toBe(502);
    expect(Date.now() - started).toBeLessThan(10000);
    spy.mockRestore();
  });
});
