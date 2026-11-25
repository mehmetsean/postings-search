import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import type { Posting } from "../src/lib/posting";
import { isPhone, noOverflow, openFilters, tabThroughAll } from "../e2e/shared";

const postings = JSON.parse(readFileSync("data/demo/postings.json", "utf8")) as Posting[];

function hasWord(p: Posting, word: string): boolean {
  const pattern = new RegExp(`(^|[^a-z0-9])${word}($|[^a-z0-9])`, "i");
  return [p.title, p.skills.join(" "), p.description].some((text) => pattern.test(text));
}

function statusFor(total: number): string {
  const word = total === 1 ? "posting" : "postings";
  const pages = Math.max(1, Math.ceil(Math.min(total, 1000) / 10));
  if (total > 1000) return `Showing the first 1000 of ${total} postings, page 1 of ${pages}`;
  return total === 0 ? "0 postings found" : `${total} ${word} found, page 1 of ${pages}`;
}

function status(page: Page) {
  return page.locator("#status");
}

async function violations(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

test("shows every demo posting at first and says it is a reduced mode", async ({ page }) => {
  await page.goto("./");
  await expect(status(page)).toHaveText(statusFor(postings.length));
  expect(postings.length).toBeGreaterThan(1000);
  const note = page.getByRole("complementary", { name: "About this demo" });
  await expect(note).toContainText("reduced static mode");
  await expect(note).toContainText("synthetic postings");
  await expect(note).toContainText("no accounts, no saved items, no alerts");
  await expect(page.getByRole("button", { name: /^Save/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Sign in" })).toHaveCount(0);
});

test("never calls the search route or any other host, through typing, a chip, sort, paging and a retry", async ({ page }, info) => {
  const seen: string[] = [];
  page.on("request", (request) => seen.push(request.url()));
  await page.goto("./");
  await expect(status(page)).toHaveText(statusFor(postings.length));
  await page.getByRole("textbox", { name: "Search postings" }).fill("sql");
  await expect(page).toHaveURL(/\?q=sql$/);
  await openFilters(page, info.project.name);
  await page.getByRole("button", { name: /^Remote \(/ }).click();
  await expect(page).toHaveURL(/remote=remote/);
  await page.getByLabel("Sort").selectOption("date");
  await expect(page).toHaveURL(/sort=date/);
  await page.getByRole("link", { name: "Next" }).click();
  await expect(page).toHaveURL(/page=2/);
  await page.route("**/demo/postings.json", (route) => route.fulfill({ status: 500, body: "no" }));
  await page.reload();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await page.unroute("**/demo/postings.json");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator(".error-box")).toHaveCount(0);
  expect(seen.length).toBeGreaterThan(8);
  expect(seen.filter((url) => url.includes("/api/"))).toEqual([]);
  expect(seen.filter((url) => !url.startsWith("http://127.0.0.1:"))).toEqual([]);
  expect(seen.some((url) => url.endsWith("/postings-search/demo/postings.json"))).toBe(true);
});

test("finds a word as you type, with the same count as a plain scan of the file", async ({ page }) => {
  const want = postings.filter((p) => hasWord(p, "optimization")).length;
  expect(want).toBeGreaterThan(0);
  await page.goto("./");
  await expect(status(page)).toHaveText(statusFor(postings.length));
  await page.getByRole("textbox", { name: "Search postings" }).fill("optimization");
  await expect(page).toHaveURL(/\?q=optimization$/);
  await expect(status(page)).toHaveText(statusFor(want));
  const first = page.locator(".result").first();
  await expect(first).toBeVisible();
  const marks = await page.locator(".result mark").allTextContents();
  expect(marks.length).toBeGreaterThan(0);
  for (const text of marks) expect(text.toLowerCase()).toBe("optimization");
});

test("filters by remote policy with a count that matches the file", async ({ page }, info) => {
  const want = postings.filter((p) => p.remote_policy === "remote").length;
  await page.goto("./");
  await expect(status(page)).toHaveText(statusFor(postings.length));
  await openFilters(page, info.project.name);
  const chip = page.getByRole("button", { name: `Remote (${want})` });
  await chip.click();
  await expect(page).toHaveURL(/remote=remote/);
  await expect(status(page)).toHaveText(statusFor(want));
  await expect(page.getByRole("button", { name: /^Hybrid \(/ })).toBeVisible();
});

test("sorts newest first and pages forward and back", async ({ page }) => {
  const newest = [...postings].sort((a, b) => (a.posted_date < b.posted_date ? 1 : a.posted_date > b.posted_date ? -1 : a.id < b.id ? -1 : 1));
  await page.goto("./?sort=date");
  await expect(status(page)).toHaveText(statusFor(postings.length));
  const dates = await page.locator(".result-line span", { hasText: "Posted " }).allTextContents();
  expect(dates).toHaveLength(10);
  expect(dates[0]).toBe(`Posted ${newest[0]?.posted_date}`);
  await page.getByRole("link", { name: "Next" }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(status(page)).toBeFocused();
  const second = await page.locator(".result-line span", { hasText: "Posted " }).allTextContents();
  expect(second[0]).toBe(`Posted ${newest[10]?.posted_date}`);
  await page.goBack();
  await expect(page).not.toHaveURL(/page=2/);
});

test("stops paging at the API limit of 1000 results", async ({ page }) => {
  expect(postings.length).toBeGreaterThan(1000);
  await page.goto("./?page=100");
  await expect(status(page)).toHaveText(`Showing the first 1000 of ${postings.length} postings, page 100 of 100`);
  await expect(page.getByRole("link", { name: "Previous" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Next" })).toHaveCount(0);
});

test("keeps the search in the address bar over a reload and the back button", async ({ page }) => {
  await page.goto("./?q=dbt&remote=remote");
  const want = postings.filter((p) => hasWord(p, "dbt") && p.remote_policy === "remote").length;
  await expect(status(page)).toHaveText(statusFor(want));
  await page.reload();
  await expect(status(page)).toHaveText(statusFor(want));
  await page.getByRole("textbox", { name: "Search postings" }).fill("sql");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/q=sql/);
  await page.goBack();
  await expect(page).toHaveURL(/q=dbt/);
  await expect(status(page)).toHaveText(statusFor(want));
});

test("shows marked text and never turns posting text into HTML", async ({ page }) => {
  const evil = { ...postings[0], id: "evil-0001", title: "<img src=x onerror=window.__hit=1> Zebra", description: "Use <script>window.__hit=1</script> with zebra tools." } as Posting;
  await page.route("**/demo/postings.json", (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify([evil]) }));
  await page.goto("./?q=zebra");
  await expect(status(page)).toHaveText("1 posting found, page 1 of 1");
  await expect(page.locator(".result-title")).toContainText("<img src=x onerror=window.__hit=1> Zebra");
  await expect(page.locator(".result mark")).toHaveText(["Zebra", "zebra"]);
  expect(await page.locator(".result img, .result script").count()).toBe(0);
  expect(await page.evaluate(() => (window as unknown as { __hit?: number }).__hit)).toBeUndefined();
});

test("shows the empty state and clears it", async ({ page }) => {
  await page.goto("./?q=zzzzqx");
  await expect(page.getByText("No postings match")).toBeVisible();
  expect(await violations(page)).toEqual([]);
  await noOverflow(page);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(status(page)).toHaveText(statusFor(postings.length));
});

test("shows an error when the demo file is missing and recovers on Try again", async ({ page }) => {
  await page.route("**/demo/postings.json", (route) => route.fulfill({ status: 404, body: "no" }));
  await page.goto("./");
  await expect(page.getByRole("alert").filter({ hasText: "Search is unavailable" })).toBeVisible();
  expect(await violations(page)).toEqual([]);
  await noOverflow(page);
  await page.unroute("**/demo/postings.json");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(status(page)).toHaveText(statusFor(postings.length));
});

test("has no axe violations and no horizontal scroll", async ({ page }, info) => {
  await page.goto("./?q=sql");
  await expect(status(page)).toHaveText(statusFor(postings.filter((p) => hasWord(p, "sql")).length));
  expect(await violations(page)).toEqual([]);
  await noOverflow(page);
  await openFilters(page, info.project.name);
  expect(await violations(page)).toEqual([]);
  await noOverflow(page);
});

test("does not overflow with a long query and the filters open", async ({ page }, info) => {
  await page.goto(`./?q=${"a".repeat(200)}&skills=${"b".repeat(40)}`);
  await openFilters(page, info.project.name);
  await expect(page.getByText("No postings match")).toBeVisible();
  await noOverflow(page);
});

test("reaches every control with Tab and shows a 3 pixel focus ring", async ({ page }, info) => {
  await page.goto("./");
  await expect(status(page)).toHaveText(statusFor(postings.length));
  if (isPhone(info.project.name)) await page.getByRole("button", { name: /^Filters/ }).click();
  const result = await tabThroughAll(page);
  expect(result.total).toBeGreaterThanOrEqual(8);
  expect(result.bad).toEqual([]);
  expect(result.seen).toBe(result.total);
});

test("starts with the skip link, then the search box", async ({ page }) => {
  await page.goto("./");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("textbox", { name: "Search postings" })).toBeFocused();
});

test("answers an unknown path with the not found page", async ({ page }) => {
  const response = await page.goto("./nope");
  expect(response?.status()).toBe(404);
  await noOverflow(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page not found");
  await expect(page.getByRole("link", { name: "Back to search" })).toBeVisible();
  expect(await violations(page)).toEqual([]);
});
