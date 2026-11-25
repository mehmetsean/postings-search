import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { accountBar, alert, createAccount, expect, newEmail, noOverflow, password, status, tabThroughAll, test } from "./helpers";

async function violations(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

test("sign up, sign out and sign in again", async ({ page }, info) => {
  const email = newEmail(info.project.name);
  await createAccount(page, email);
  await expect(page).toHaveURL("/");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
  await expect(accountBar(page)).not.toContainText("Signed in as");
  await page.getByRole("link", { name: "Sign in" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("wrong-pass");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(alert(page)).toHaveText("Email or password is wrong");
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
  await expect(accountBar(page)).toContainText(`Signed in as ${email}`);
});

test("a second sign up with the same email says so", async ({ page }, info) => {
  const email = newEmail(info.project.name);
  await createAccount(page, email);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
  await page.goto("/signin");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(alert(page)).toHaveText("An account with this email exists. Use Sign in.");
});

test("a weak password is refused", async ({ page }, info) => {
  await page.goto("/signin");
  await page.getByLabel("Email").fill(newEmail(info.project.name));
  await page.getByLabel("Password").fill("abc");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(alert(page)).toHaveText("Use a password with at least 6 characters");
});

test("a guest can save a posting", async ({ page }) => {
  await page.goto("/signin");
  await page.getByRole("button", { name: "Continue as guest" }).click();
  await expect(page).toHaveURL("/");
  await expect(accountBar(page)).toContainText("Signed in as guest");
  await page.goto("/postings/fx-0009-bi-dev");
  await page.getByRole("button", { name: "Save BI Developer" }).click();
  await expect(page.getByRole("button", { name: "Remove from saved BI Developer" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Remove from saved BI Developer" })).toBeVisible();
});

test("a signed-out visitor sees no save controls and a sign-in prompt on the Saved page", async ({ page }) => {
  await page.goto("/?q=dbt");
  await expect(status(page)).toHaveText("2 postings found, page 1 of 1");
  await expect(page.getByRole("button", { name: /^Save/ })).toHaveCount(0);
  await expect(page.getByLabel("Name for this search")).toHaveCount(0);
  await page.goto("/postings/fx-0009-bi-dev");
  await expect(page.getByRole("button", { name: /^Save/ })).toHaveCount(0);
  await page.goto("/saved");
  await expect(page.getByText("Sign in to see your saved items.")).toBeVisible();
});

test("save a posting from the results, see it on the Saved page, keep it after reload and remove it", async ({ page }, info) => {
  await createAccount(page, newEmail(info.project.name));
  await page.goto("/?q=dbt&sort=date");
  await expect(status(page)).toHaveText("2 postings found, page 1 of 1");
  await expect(page.getByRole("button", { name: /^Save (Analytics|Senior)/ })).toHaveCount(2);
  await page.getByRole("button", { name: "Save Analytics Engineer" }).click();
  await expect(page.getByRole("button", { name: "Remove from saved Analytics Engineer" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Save Senior Data Engineer" })).toBeVisible();
  await page.getByRole("link", { name: "Saved" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Saved");
  const list = page.getByRole("list", { name: "Saved postings" });
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(list.getByRole("link", { name: "Analytics Engineer" })).toBeVisible();
  await page.reload();
  await expect(list.getByRole("link", { name: "Analytics Engineer" })).toBeVisible();
  await list.getByRole("link", { name: "Analytics Engineer" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Analytics Engineer");
  await expect(page.getByRole("button", { name: "Remove from saved Analytics Engineer" })).toBeVisible();
  await page.getByRole("button", { name: "Remove from saved Analytics Engineer" }).click();
  await expect(page.getByRole("button", { name: "Save Analytics Engineer" })).toBeEnabled();
  await page.goto("/saved");
  await expect(page.getByText("No saved postings yet.")).toBeVisible();
});

test("save a search, see it on the Saved page and reopen it", async ({ page }, info) => {
  await createAccount(page, newEmail(info.project.name));
  await page.goto("/?q=DBT&remote=remote&page=1&evil=1");
  await expect(status(page)).toHaveText("2 postings found, page 1 of 1");
  await page.getByLabel("Name for this search").fill("Remote dbt");
  await page.getByRole("button", { name: "Save this search" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Search saved" })).toBeVisible();
  await page.getByRole("link", { name: "Saved" }).click();
  const link = page.getByRole("list", { name: "Saved searches" }).getByRole("link", { name: "Remote dbt" });
  await expect(link).toHaveAttribute("href", "/?q=dbt&remote=remote");
  await link.click();
  await expect(page).toHaveURL(/\/\?q=dbt&remote=remote$/);
  await expect(status(page)).toHaveText("2 postings found, page 1 of 1");
  await page.getByRole("link", { name: "Saved" }).click();
  await page.getByRole("button", { name: "Remove Remote dbt" }).click();
  await expect(page.getByText("No saved searches yet.")).toBeVisible();
});

test("a user cannot save a 21st search", async ({ page }, info) => {
  await createAccount(page, newEmail(info.project.name));
  await page.goto("/?q=dbt");
  await expect(status(page)).toHaveText("2 postings found, page 1 of 1");
  for (let i = 1; i <= 20; i++) {
    await page.getByLabel("Name for this search").fill(`Search ${i}`);
    await page.getByRole("button", { name: "Save this search" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Search saved" })).toBeVisible();
  }
  await page.getByLabel("Name for this search").fill("One too many");
  await page.getByRole("button", { name: "Save this search" }).click();
  await expect(alert(page)).toHaveText("You can save 20 searches. Remove one first.");
  await page.goto("/saved");
  await expect(page.getByRole("list", { name: "Saved searches" }).getByRole("listitem")).toHaveCount(20);
});

test("another user does not see the saved items", async ({ page, browser }, info) => {
  await createAccount(page, newEmail(info.project.name));
  await page.goto("/postings/fx-0009-bi-dev");
  await page.getByRole("button", { name: "Save BI Developer" }).click();
  await expect(page.getByRole("button", { name: "Remove from saved BI Developer" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Remove from saved BI Developer" })).toBeVisible();
  const other = await browser.newContext({ baseURL: info.project.use.baseURL, viewport: info.project.use.viewport });
  const second = await other.newPage();
  await createAccount(second, newEmail(info.project.name));
  await second.goto("/saved");
  await expect(second.getByText("No saved postings yet.")).toBeVisible();
  await expect(second.getByText("BI Developer")).toHaveCount(0);
  await other.close();
});

test("signing out hides the Saved link and the saved items", async ({ page }, info) => {
  await createAccount(page, newEmail(info.project.name));
  await page.goto("/postings/fx-0009-bi-dev");
  await page.getByRole("button", { name: "Save BI Developer" }).click();
  await expect(page.getByRole("button", { name: "Remove from saved BI Developer" })).toBeEnabled();
  await page.getByRole("link", { name: "Saved" }).click();
  await expect(page.getByRole("link", { name: "BI Developer" })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("link", { name: "Saved" })).toHaveCount(0);
  await expect(page.getByText("Sign in to see your saved items.")).toBeVisible();
  await expect(page.getByRole("link", { name: "BI Developer" })).toHaveCount(0);
});

test("the sign-in page has no axe violations and no overflow", async ({ page }) => {
  await page.goto("/signin");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sign in");
  expect(await violations(page)).toEqual([]);
  await noOverflow(page);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.locator(":invalid").first()).toBeVisible();
});

test("the Saved page has no axe violations and no overflow, also with long values and a long email", async ({ page }, info) => {
  const email = `${"a".repeat(60)}-${newEmail(info.project.name)}`;
  await createAccount(page, email);
  await page.goto("/saved");
  await expect(page.getByText("No saved postings yet.")).toBeVisible();
  expect(await violations(page)).toEqual([]);
  await noOverflow(page);
  await page.goto("/postings/fx-0009-bi-dev");
  await page.getByRole("button", { name: "Save BI Developer" }).click();
  await expect(page.getByRole("button", { name: "Remove from saved BI Developer" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Remove from saved BI Developer" })).toBeVisible();
  await page.goto("/?q=dbt");
  await expect(status(page)).toHaveText("2 postings found, page 1 of 1");
  await page.getByLabel("Name for this search").fill("n".repeat(60));
  await page.getByRole("button", { name: "Save this search" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Search saved" })).toBeVisible();
  expect(await violations(page)).toEqual([]);
  await noOverflow(page);
  await page.goto("/saved");
  await expect(page.getByRole("list", { name: "Saved searches" }).getByRole("listitem")).toHaveCount(1);
  expect(await violations(page)).toEqual([]);
  await noOverflow(page);
});

test("every control on the sign-in and Saved pages can be reached with Tab and shows the focus ring", async ({ page }, info) => {
  await page.goto("/signin");
  await expect(page.getByLabel("Email")).toBeVisible();
  let result = await tabThroughAll(page);
  expect(result.total).toBeGreaterThanOrEqual(6);
  expect(result.bad).toEqual([]);
  expect(result.seen).toBe(result.total);
  await createAccount(page, newEmail(info.project.name));
  await page.goto("/postings/fx-0009-bi-dev");
  await page.getByRole("button", { name: "Save BI Developer" }).click();
  await expect(page.getByRole("button", { name: "Remove from saved BI Developer" })).toBeEnabled();
  await page.goto("/?q=dbt");
  await page.getByLabel("Name for this search").fill("Keyboard");
  await page.getByRole("button", { name: "Save this search" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Search saved" })).toBeVisible();
  await page.goto("/saved");
  await expect(page.getByRole("list", { name: "Saved searches" }).getByRole("listitem")).toHaveCount(1);
  result = await tabThroughAll(page);
  expect(result.total).toBeGreaterThanOrEqual(7);
  expect(result.bad).toEqual([]);
  expect(result.seen).toBe(result.total);
});

test("sign in with the keyboard only", async ({ page }, info) => {
  const email = newEmail(info.project.name);
  await createAccount(page, email);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
  await page.goto("/signin");
  await page.getByLabel("Email").focus();
  await page.keyboard.type(email);
  await page.keyboard.press("Tab");
  await page.keyboard.type(password);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/");
  await expect(accountBar(page)).toContainText(`Signed in as ${email}`);
});
