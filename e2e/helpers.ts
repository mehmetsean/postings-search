import { randomUUID } from "node:crypto";
import { expect, test as base, type Page } from "@playwright/test";
import { clearKeys } from "./global-setup";

export const test = base.extend({
  page: async ({ page }, provide) => {
    await clearKeys(["rate:*"]);
    await provide(page);
  },
});

export { expect };

export function status(page: Page) {
  return page.locator("#status");
}

export async function noOverflow(page: Page): Promise<void> {
  const widths = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(widths.scroll).toBeLessThanOrEqual(widths.client);
}

export function isPhone(name: string): boolean {
  return name === "phone";
}

export async function openFilters(page: Page, name: string): Promise<void> {
  if (isPhone(name)) await page.getByRole("button", { name: /^Filters/ }).click();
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

export async function tabThroughAll(page: Page): Promise<{ total: number; seen: number; bad: string[] }> {
  const total = await page.evaluate(() => {
    const items = [...document.querySelectorAll<HTMLElement>("a[href], button, input, select")].filter(
      (el) => el.getClientRects().length > 0 && !el.hasAttribute("disabled"),
    );
    items.forEach((el, i) => el.setAttribute("data-tab-id", String(i)));
    return items.length;
  });
  const seen = new Set<string>();
  const bad: string[] = [];
  for (let i = 0; i < total + 5; i++) {
    await page.keyboard.press("Tab");
    const now = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      const style = el ? getComputedStyle(el) : null;
      return {
        id: el?.getAttribute("data-tab-id") ?? null,
        label: el?.textContent?.trim() || el?.getAttribute("name") || el?.tagName || "",
        width: style?.outlineWidth,
        line: style?.outlineStyle,
      };
    });
    if (now.id === null) continue;
    seen.add(now.id);
    if (now.width !== "3px" || now.line !== "solid") bad.push(now.label);
  }
  return { total, seen: seen.size, bad };
}

export function alert(page: Page) {
  return page.locator("[role=alert]:not(#__next-route-announcer__)");
}
