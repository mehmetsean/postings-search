import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { noOverflow, tabThroughAll } from "../e2e/shared";

async function violations(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

const box = (page: Page) => page.getByRole("textbox", { name: "Resume text" });
const matchButton = (page: Page) => page.getByRole("button", { name: "Match", exact: true });
const status = (page: Page) => page.locator("#match-status");

test("is reached from the search page with a link and a keyboard", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("link", { name: "Match my resume" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/postings-search\/match\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Match my resume");
  await page.getByRole("link", { name: "Back to search" }).click();
  await expect(page).toHaveURL(/\/postings-search\/$/);
});

test("ranks ten postings and shows the reasons as text", async ({ page }) => {
  await page.goto("./match/");
  await expect(status(page)).toHaveText("");
  await box(page).fill("Senior analyst. 6 years of experience. SQL and Power BI.");
  await matchButton(page).click();
  await expect(status(page)).toHaveText("10 matches, highest score first");
  await expect(status(page)).toBeFocused();
  const items = page.locator(".result");
  await expect(items).toHaveCount(10);
  const texts = await items.allTextContents();
  for (const text of texts) {
    expect(text).toMatch(/Score \d+ of 100/);
    expect(text).toMatch(/Matched skills: .*(sql|power bi)/);
    expect(text).toContain("Missing skills:");
    expect(text).toMatch(/You list 6 years|The posting lists no years/);
    expect(text).toContain("your resume reads senior");
  }
  const scores = texts.map((text) => Number(/Score (\d+) of 100/.exec(text)?.[1]));
  expect(scores).toEqual([...scores].sort((a, b) => b - a));
  await expect(page.getByText("Skills: power bi, sql. Years: 6. Level: senior.")).toBeVisible();
});

test("shows the empty state, the empty input message and the too long message", async ({ page }) => {
  await page.goto("./match/");
  await matchButton(page).click();
  await expect(page.locator(".error-box")).toHaveText("Paste your resume text first.");
  await box(page).fill("I like cooking");
  await matchButton(page).click();
  await expect(status(page)).toHaveText("No matches");
  await expect(page.getByText("No known skills found in the text")).toBeVisible();
  expect(await violations(page)).toEqual([]);
  await box(page).fill("sql ".padEnd(20001, "x"));
  await matchButton(page).click();
  await expect(page.locator(".error-box")).toHaveText("The resume text is too long: 20,000 characters at most, and this one has 20,001.");
  expect(await violations(page)).toEqual([]);
  await noOverflow(page);
  await box(page).fill("sql ".padEnd(20000, "x"));
  await matchButton(page).click();
  await expect(status(page)).toHaveText("10 matches, highest score first");
});

test("shows an error when the postings file is missing and recovers on the next try", async ({ page }) => {
  await page.route("**/demo/postings.json", (route) => route.fulfill({ status: 500, body: "no" }));
  await page.goto("./match/");
  await box(page).fill("sql");
  await matchButton(page).click();
  await expect(page.locator(".error-box")).toHaveText("Postings could not be loaded. Try again.");
  expect(await violations(page)).toEqual([]);
  await page.unroute("**/demo/postings.json");
  await matchButton(page).click();
  await expect(status(page)).toHaveText("10 matches, highest score first");
  await expect(page.locator(".error-box")).toHaveCount(0);
});

test("never sends the resume text anywhere and does not keep it, through the whole flow", async ({ page, context }) => {
  const marker = "zqprivatemarker7731";
  const text = `Senior analyst. 6 years of experience. SQL. ${marker}`;
  const seen: { url: string; method: string; body: string }[] = [];
  page.on("request", (request) => seen.push({ url: request.url(), method: request.method(), body: request.postData() ?? "" }));
  await page.goto("./");
  await page.getByRole("link", { name: "Match my resume" }).click();
  await box(page).fill(text);
  await matchButton(page).click();
  await expect(status(page)).toHaveText("10 matches, highest score first");
  await box(page).fill(`${text} dbt`);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByText(/Skills: dbt, sql/)).toBeVisible();
  await box(page).fill("x".repeat(20001));
  await matchButton(page).click();
  await expect(page.locator(".error-box")).toBeVisible();
  await box(page).fill("");
  await matchButton(page).click();
  await page.goBack();
  await page.goForward();
  await expect(box(page)).toBeVisible();
  expect(seen.length).toBeGreaterThan(4);
  for (const item of seen) {
    expect(item.method).toBe("GET");
    expect(item.body).toBe("");
    expect(item.url.startsWith("http://127.0.0.1:")).toBe(true);
    expect(decodeURIComponent(item.url)).not.toContain(marker);
    expect(item.url).not.toContain("?");
  }
  expect(seen.filter((item) => item.url.includes("/api/"))).toEqual([]);
  expect(seen.some((item) => item.url.endsWith("/postings-search/demo/postings.json"))).toBe(true);
  expect(page.url()).not.toContain(marker);
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
  expect(await page.evaluate(() => document.cookie)).toBe("");
  expect(await context.cookies()).toEqual([]);
});

test("has no axe violations and no horizontal scroll, with results and a long unbroken text", async ({ page }) => {
  await page.goto("./match/");
  expect(await violations(page)).toEqual([]);
  await noOverflow(page);
  await box(page).fill(`${"a".repeat(5000)} sql python dbt`);
  await matchButton(page).click();
  await expect(status(page)).toHaveText("10 matches, highest score first");
  expect(await violations(page)).toEqual([]);
  await noOverflow(page);
});

test("works with the keyboard alone and shows a 3 pixel focus ring on every control", async ({ page }) => {
  await page.goto("./match/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(box(page)).toBeFocused();
  await page.keyboard.type("sql and python");
  await page.keyboard.press("Tab");
  await expect(matchButton(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(status(page)).toHaveText("10 matches, highest score first");
  await expect(status(page)).toBeFocused();
  const result = await tabThroughAll(page);
  expect(result.total).toBeGreaterThanOrEqual(3);
  expect(result.bad).toEqual([]);
  expect(result.seen).toBe(result.total);
});
