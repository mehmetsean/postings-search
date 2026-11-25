import type { Page } from "@playwright/test";
import { expect, isPhone, noOverflow, openFilters, status, test } from "./helpers";

const titles = (page: Page) => page.locator(".result-list .result-title");

test("stops paging at the API limit of 1000 results", async ({ page }) => {
  await page.route("**/api/search**", async (route) => {
    const real = await route.fetch({ url: route.request().url().replace("page=100", "page=1") });
    const body = (await real.json()) as Record<string, unknown>;
    await route.fulfill({ response: real, json: { ...body, total: 2500, page: 100 } });
  });
  await page.goto("/?page=100");
  await expect(status(page)).toHaveText("Showing the first 1000 of 2500 postings, page 100 of 100");
  await expect(page.getByRole("link", { name: "Next" })).toHaveCount(0);
});

test("the first view lists 10 of 24 postings with facet counts", async ({ page }, info) => {
  await page.goto("/");
  await expect(status(page)).toHaveText("24 postings found, page 1 of 3");
  await expect(titles(page)).toHaveCount(10);
  await openFilters(page, info.project.name);
  await expect(page.getByRole("button", { name: "Remote (8)" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Hybrid (9)" })).toBeVisible();
  await expect(page.getByRole("button", { name: "On site (7)" })).toBeVisible();
});

test("typing a query shows the hand-counted result and puts it in the URL", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("textbox", { name: "Search postings" }).fill("dbt");
  await expect(status(page)).toHaveText("2 postings found, page 1 of 1");
  await expect(page).toHaveURL(/\?q=dbt$/);
  await expect(page.locator("mark")).toHaveText(["dbt"]);
});

test("a title match is marked in every result", async ({ page }) => {
  await page.goto("/?q=analyst");
  await expect(status(page)).toHaveText("6 postings found, page 1 of 1");
  const marked = page.locator(".result-title mark");
  await expect(marked).toHaveCount(6);
  await expect(marked.first()).toHaveText("Analyst");
});

test("a result shows its fields and Salary not listed", async ({ page }) => {
  await page.goto("/?q=data+analyst&remote=remote");
  await expect(status(page)).toHaveText("1 posting found, page 1 of 1");
  const item = page.locator(".result");
  await expect(item).toContainText("Data Analyst");
  await expect(item).toContainText("Northwind Sample Foods, Remote, US");
  await expect(item).toContainText("Remote");
  await expect(item).toContainText("Mid");
  await expect(item).toContainText("Salary not listed");
  await expect(item).toContainText("Posted 2026-10-20");
  await expect(item.getByRole("list", { name: "Skills" }).getByRole("listitem")).toHaveText(["sql", "python", "excel"]);
});

test("a filter chip narrows the result and the URL keeps it after a reload", async ({ page }, info) => {
  await page.goto("/?q=sql");
  await expect(status(page)).toHaveText("16 postings found, page 1 of 2");
  await openFilters(page, info.project.name);
  await page.getByRole("button", { name: /^Remote \(/ }).click();
  await expect(status(page)).toHaveText("6 postings found, page 1 of 1");
  await expect(page).toHaveURL(/\?q=sql&remote=remote$/);
  await expect(page.getByRole("button", { name: "Hybrid (7)" })).toBeVisible();
  await expect(page.getByRole("button", { name: "On site (3)" })).toBeVisible();
  await page.reload();
  await expect(status(page)).toHaveText("6 postings found, page 1 of 1");
  await openFilters(page, info.project.name);
  await expect(page.getByRole("button", { name: /^Remote \(/ })).toHaveAttribute("aria-pressed", "true");
});

test("a second remote value can be picked after the first", async ({ page }, info) => {
  await page.goto("/?q=sql&remote=remote");
  await expect(status(page)).toHaveText("6 postings found, page 1 of 1");
  await openFilters(page, info.project.name);
  await page.getByRole("button", { name: "Hybrid (7)" }).click();
  await expect(status(page)).toHaveText("7 postings found, page 1 of 1");
  await expect(page).toHaveURL(/\?q=sql&remote=hybrid$/);
  await expect(page.getByRole("button", { name: "Hybrid (7)" })).toHaveAttribute("aria-pressed", "true");
});

test("the back button restores the earlier search", async ({ page }, info) => {
  await page.goto("/?q=sql");
  await expect(status(page)).toHaveText("16 postings found, page 1 of 2");
  await openFilters(page, info.project.name);
  await page.getByRole("button", { name: /^Senior \(/ }).click();
  await expect(status(page)).toHaveText("4 postings found, page 1 of 1");
  await page.goBack();
  await expect(status(page)).toHaveText("16 postings found, page 1 of 2");
  await expect(page).toHaveURL(/\?q=sql$/);
});

test("the salary form applies a minimum", async ({ page }, info) => {
  await page.goto("/");
  await expect(status(page)).toHaveText("24 postings found, page 1 of 3");
  await openFilters(page, info.project.name);
  await page.getByLabel("Minimum salary (USD)").fill("150000");
  await page.getByRole("button", { name: "Apply salary" }).click();
  await expect(status(page)).toHaveText("5 postings found, page 1 of 1");
  await expect(page).toHaveURL(/salaryMin=150000/);
});

test("the posted within chip and the sort menu go into the URL", async ({ page }, info) => {
  await page.goto("/");
  await expect(status(page)).toHaveText("24 postings found, page 1 of 3");
  await openFilters(page, info.project.name);
  await page.getByRole("button", { name: "30 days" }).click();
  await expect(page).toHaveURL(/postedWithin=30/);
  await expect(status(page)).toHaveText("12 postings found, page 1 of 2");
  await page.getByLabel("Sort").selectOption("date");
  await expect(page).toHaveURL(/postedWithin=30&sort=date/);
  await expect(titles(page).first()).toHaveText("Junior Data Analyst");
  await page.goto("/?postedWithin=7");
  await expect(page.getByText("No postings match")).toBeVisible();
});

test("sort by newest puts the latest posting first", async ({ page }) => {
  await page.goto("/?q=sql&sort=date");
  await expect(titles(page).first()).toHaveText("Junior Data Analyst");
});

test("paging goes to page 2 and back", async ({ page }) => {
  await page.goto("/?q=sql&sort=date");
  await expect(status(page)).toHaveText("16 postings found, page 1 of 2");
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(status(page)).not.toBeInViewport();
  await page.getByRole("link", { name: "Next" }).click();
  await expect(status(page)).toHaveText("16 postings found, page 2 of 2");
  await expect(status(page)).toBeFocused();
  await expect(status(page)).toBeInViewport();
  await expect(titles(page)).toHaveCount(6);
  await expect(titles(page).first()).toHaveText("BI Developer");
  await expect(page).toHaveURL(/page=2/);
  await page.getByRole("link", { name: "Previous" }).click();
  await expect(titles(page)).toHaveCount(10);
});

test("opening a posting and coming back keeps the search", async ({ page }) => {
  await page.goto("/?q=sql&sort=date&page=2");
  await page.getByRole("link", { name: "BI Developer" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("BI Developer");
  await expect(page.getByText("USD 85,000 to 105,000")).toBeVisible();
  await page.getByRole("link", { name: "Back to search results" }).click();
  await expect(page).toHaveURL(/\?q=sql&sort=date&page=2$/);
  await expect(status(page)).toHaveText("16 postings found, page 2 of 2");
  await expect(titles(page).first()).toHaveText("BI Developer");
});

test("the empty state offers to clear the filters", async ({ page }) => {
  await page.goto("/?q=zzzzqx&remote=remote");
  await expect(page.getByText("No postings match")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(status(page)).toHaveText("24 postings found, page 1 of 3");
  await expect(page).toHaveURL(/\/$/);
});

test("an invalid URL value is ignored instead of breaking the page", async ({ page }) => {
  await page.goto("/?remote=moon&page=-3&salaryMin=abc");
  await expect(status(page)).toHaveText("24 postings found, page 1 of 3");
});

test("an older slow answer never replaces a newer one", async ({ page }) => {
  let held = false;
  let delivered = false;
  await page.route("**/api/search?q=sq&**", async (route) => {
    held = true;
    const response = await route.fetch();
    await new Promise((resolve) => setTimeout(resolve, 1200));
    await route.fulfill({ response }).catch(() => undefined);
    delivered = true;
  });
  await page.goto("/");
  const box = page.getByRole("textbox", { name: "Search postings" });
  await box.fill("sq");
  await expect.poll(() => held).toBe(true);
  await box.fill("sql");
  await expect(status(page)).toHaveText("16 postings found, page 1 of 2");
  await expect.poll(() => delivered, { timeout: 5000 }).toBe(true);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(status(page)).toHaveText("16 postings found, page 1 of 2");
  await expect(page.getByText("No postings match")).toHaveCount(0);
});

test("a page past the last page says so and links to page 1", async ({ page }) => {
  await page.goto("/?q=sql&page=3");
  await expect(page.getByText("Page 3 is past the last page")).toBeVisible();
  await expect(status(page)).toHaveText("16 postings found");
  await page.getByRole("link", { name: "Go to page 1" }).click();
  await expect(status(page)).toHaveText("16 postings found, page 1 of 2");
  await expect(page).toHaveURL(/\?q=sql$/);
});

test("Escape with an empty search adds no history entry", async ({ page }) => {
  await page.goto("/");
  await expect(status(page)).toHaveText("24 postings found, page 1 of 3");
  const before = await page.evaluate(() => history.length);
  await page.getByRole("textbox", { name: "Search postings" }).press("Escape");
  expect(await page.evaluate(() => history.length)).toBe(before);
});

for (const [code, message] of [
  [429, "Too many searches, wait a moment"],
  [503, "Search is unavailable"],
  [500, "Something went wrong with the search"],
] as const) {
  test(`status ${code} shows the message and a retry that works`, async ({ page }) => {
    let fail = true;
    await page.route("**/api/search**", async (route) => {
      if (!fail) return route.continue();
      await route.fulfill({
        status: code,
        contentType: "application/json",
        body: JSON.stringify({ error: { code: "x", message: "m", field: "" } }),
      });
    });
    await page.goto("/");
    await expect(page.locator(".error-box")).toContainText(message);
    await expect(page.getByText("No postings match")).toHaveCount(0);
    fail = false;
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(status(page)).toHaveText("24 postings found, page 1 of 3");
    await expect(page.locator(".error-box")).toHaveCount(0);
  });
}

test("the loading state is visible while the answer is slow", async ({ page }) => {
  await page.route("**/api/search**", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800));
    await route.continue();
  });
  await page.goto("/");
  await expect(status(page)).toHaveText("Loading results");
  await expect(page.getByRole("region", { name: "Results" })).toHaveAttribute("aria-busy", "true");
  await expect(status(page)).toHaveText("24 postings found, page 1 of 3");
  await expect(page.getByRole("region", { name: "Results" })).toHaveAttribute("aria-busy", "false");
});

test("filters collapse on a phone and stay open on a desktop", async ({ page }, info) => {
  await page.goto("/");
  await expect(status(page)).toHaveText("24 postings found, page 1 of 3");
  const chip = page.getByRole("button", { name: "Remote (8)" });
  if (isPhone(info.project.name)) {
    await expect(chip).toBeHidden();
    const toggle = page.getByRole("button", { name: "Filters" });
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(chip).toBeVisible();
    await noOverflow(page);
  } else {
    await expect(chip).toBeVisible();
    await expect(page.getByRole("button", { name: "Filters" })).toBeHidden();
  }
});

test("no horizontal overflow on the search page", async ({ page }) => {
  await page.goto("/");
  await expect(status(page)).toHaveText("24 postings found, page 1 of 3");
  await noOverflow(page);
});

test("no horizontal overflow with a 40 character skill and the filters open", async ({ page }, info) => {
  const skill = "w".repeat(40);
  await page.goto(`/?skills=${skill}`);
  await expect(page.getByText("No postings match")).toBeVisible();
  await openFilters(page, info.project.name);
  await expect(page.getByRole("button", { name: `${skill} (0)` })).toBeVisible();
  await noOverflow(page);
});

test("no horizontal overflow with a 200 character query", async ({ page }) => {
  await page.goto(`/?q=${"w".repeat(200)}`);
  await expect(page.getByText("No postings match")).toBeVisible();
  await noOverflow(page);
});

test("no horizontal overflow in the error state", async ({ page }, info) => {
  await page.route("**/api/search**", (route) =>
    route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: { code: "x", message: "m", field: "" } }) }),
  );
  await page.goto(`/?skills=${"w".repeat(40)}`);
  await expect(page.locator(".error-box")).toContainText("Search is unavailable");
  await openFilters(page, info.project.name);
  await noOverflow(page);
});

test("no horizontal overflow on a posting page and the 404 page", async ({ page }) => {
  await page.goto("/postings/fx-0009-bi-dev");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("BI Developer");
  await noOverflow(page);
  await page.goto("/postings/fx-9999-unknown");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Posting not found");
  await noOverflow(page);
});
