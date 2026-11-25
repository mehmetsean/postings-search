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
