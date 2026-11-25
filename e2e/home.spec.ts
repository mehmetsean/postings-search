import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

const fixture = JSON.parse(readFileSync("data/fixture/postings.json", "utf8")) as { title: string }[];
const firstTen = fixture.slice(0, 10).map((p) => p.title);

test("home page shows the heading and the first 10 fixture titles", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("postings-search");
  await expect(page.locator("ul.titles li")).toHaveText(firstTen);
  expect(firstTen).toHaveLength(10);
  expect(firstTen[0]).toBe("Operations Analyst");
});

test("home page has no axe violations", async ({ page }) => {
  await page.goto("/");
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});

test("home page has no horizontal overflow", async ({ page }) => {
  await page.goto("/");
  const widths = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(widths.scroll).toBeLessThanOrEqual(widths.client);
});
