import { expect, type Page } from "@playwright/test";

export async function noOverflow(page: Page): Promise<void> {
  const widths = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(widths.scroll).toBeLessThanOrEqual(widths.client);
}

export async function tabThroughAll(page: Page): Promise<{ total: number; seen: number; bad: string[] }> {
  const total = await page.evaluate(() => {
    const items = [...document.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea")].filter(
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

export function isPhone(name: string): boolean {
  return name === "phone";
}

export async function openFilters(page: Page, name: string): Promise<void> {
  if (isPhone(name)) await page.getByRole("button", { name: /^Filters/ }).click();
}
