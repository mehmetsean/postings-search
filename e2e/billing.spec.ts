import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { buildEvent, sendEvent } from "../src/lib/billing/samples";
import { accountBar, createAccount, expect, newEmail, noOverflow, password, tabThroughAll, test } from "./helpers";
import { authPort, port } from "./env";

const secret = "whsec_local";
const webhook = `http://127.0.0.1:${port}/api/stripe/webhook`;
const eventId = () => `evt_${randomUUID().replaceAll("-", "")}`;

async function userId(email: string): Promise<string> {
  const url = `http://127.0.0.1:${authPort}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key`;
  const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password, returnSecureToken: true }) });
  const body = (await response.json()) as { localId: string };
  return body.localId;
}

async function violations(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

test("a signed-out visitor is asked to sign in on /alerts", async ({ page }) => {
  await page.goto("/alerts");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Alerts");
  await expect(page.getByText("Sign in to see your plan.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Upgrade to alerts" })).toHaveCount(0);
});

test("upgrade through checkout, then the signed event turns alerts on, a deleted subscription turns them off, and a new completed event turns them on again", async ({ page }, info) => {
  const email = newEmail(info.project.name);
  await createAccount(page, email);
  await accountBar(page).getByRole("link", { name: "Alerts" }).click();
  await expect(page).toHaveURL("/alerts");
  await expect(page.getByText("Free plan", { exact: true })).toBeVisible();
  await expect(page.getByText("Alerts are not active")).toBeVisible();
  expect(await violations(page)).toEqual([]);
  await noOverflow(page);

  await page.getByRole("button", { name: "Upgrade to alerts" }).click();
  await expect(page).toHaveURL(/\/alerts\?checkout=success&session=cs_/);
  await expect(page.getByText("Checkout finished. Waiting for the confirmation.")).toBeVisible();
  await expect(page.getByText("Alerts are not active")).toBeVisible();
  expect(await violations(page)).toEqual([]);

  const uid = await userId(email);
  const done = await sendEvent(webhook, buildEvent("checkout.session.completed", uid, eventId()), secret);
  expect(done.status).toBe(200);
  await expect(page.getByText("Alerts are active")).toBeVisible();
  await expect(page.getByText("Alerts plan", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Upgrade to alerts" })).toHaveCount(0);
  await expect(page.getByText(/Waiting for the confirmation/)).toHaveCount(0);
  expect(await violations(page)).toEqual([]);
  await noOverflow(page);

  await page.reload();
  await expect(page.getByText("Alerts are active")).toBeVisible();

  const gone = await sendEvent(webhook, buildEvent("customer.subscription.deleted", uid, eventId()), secret);
  expect(gone.status).toBe(200);
  await expect(page.getByText("Alerts are not active")).toBeVisible();
  await expect(page.getByRole("button", { name: "Upgrade to alerts" })).toBeVisible();

  const again = await sendEvent(webhook, buildEvent("checkout.session.completed", uid, eventId()), secret);
  expect(await again.json()).toEqual({ received: true, result: "applied" });
  await expect(page.getByText("Alerts are active")).toBeVisible();
});

test("the cancel state says nothing was paid, and the upgrade shows an error when checkout is down", async ({ page }, info) => {
  await createAccount(page, newEmail(info.project.name));
  await page.goto("/alerts?checkout=cancel");
  await expect(page.getByText("Checkout was cancelled. No payment was made.")).toBeVisible();
  expect(await violations(page)).toEqual([]);
  await page.route("**/api/stripe/checkout", (route) => route.fulfill({ status: 502, contentType: "application/json", body: '{"error":"checkout_unavailable"}' }));
  await page.getByRole("button", { name: "Upgrade to alerts" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Checkout is not available, try again" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Upgrade to alerts" })).toBeEnabled();
  await noOverflow(page);
});

test("every control on the alerts page works with Tab and shows the focus ring", async ({ page }, info) => {
  await createAccount(page, newEmail(info.project.name));
  await page.goto("/alerts");
  await expect(page.getByRole("button", { name: "Upgrade to alerts" })).toBeVisible();
  const result = await tabThroughAll(page);
  expect(result.total).toBeGreaterThan(3);
  expect(result.seen).toBe(result.total);
  expect(result.bad).toEqual([]);
});
