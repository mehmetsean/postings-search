import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, noOverflow, openFilters, status, test } from "./helpers";

async function violations(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

test("the search page has no axe violations", async ({ page }, info) => {
  await page.goto("/?q=sql");
  await expect(status(page)).toHaveText("16 postings found, page 1 of 2");
  expect(await violations(page)).toEqual([]);
  await openFilters(page, info.project.name);
  expect(await violations(page)).toEqual([]);
  await noOverflow(page);
});

test("the empty state has no axe violations", async ({ page }) => {
  await page.goto("/?q=zzzzqx");
  await expect(page.getByText("No postings match")).toBeVisible();
  expect(await violations(page)).toEqual([]);
  await noOverflow(page);
});

test("the error state has no axe violations", async ({ page }) => {
  await page.route("**/api/search**", (route) =>
    route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: { code: "x", message: "m", field: "" } }) }),
  );
  await page.goto("/");
  await expect(page.locator(".error-box")).toBeVisible();
  expect(await violations(page)).toEqual([]);
});

test("a posting page has no axe violations", async ({ page }) => {
  await page.goto("/postings/fx-0009-bi-dev");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("BI Developer");
  expect(await violations(page)).toEqual([]);
});

test("the 404 page has no axe violations", async ({ page }) => {
  await page.goto("/postings/fx-9999-unknown");
  expect(await violations(page)).toEqual([]);
});
