import { randomUUID } from "node:crypto";
import { expect, test as base, type Page } from "@playwright/test";
import { clearKeys } from "./global-setup";
import { isPhone, noOverflow, openFilters, tabThroughAll } from "./shared";

export const test = base.extend({
  page: async ({ page }, provide) => {
    await clearKeys(["rate:*"]);
    await provide(page);
  },
});

export { expect, isPhone, noOverflow, openFilters, tabThroughAll };

export function status(page: Page) {
  return page.locator("#status");
}

let counter = 0;

export function newEmail(project: string): string {
  counter += 1;
  return `user-${project}-${counter}-${randomUUID()}@example.test`;
}

export const password = "pass-word-1";

export async function createAccount(page: Page, email: string): Promise<void> {
  await page.goto("/signin");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL("/");
  await expect(accountBar(page)).toContainText(`Signed in as ${email}`);
}

export function accountBar(page: Page) {
  return page.getByRole("navigation", { name: "Account" });
}

export function alert(page: Page) {
  return page.locator("[role=alert]:not(#__next-route-announcer__)");
}
