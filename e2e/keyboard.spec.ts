import { expect, isPhone, status, test } from "./helpers";

test("the skip link comes first and jumps to the main area", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to main content" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main$/);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("textbox", { name: "Search postings" })).toBeFocused();
});

test("search, clear and filter with the keyboard only", async ({ page }, info) => {
  await page.goto("/");
  await expect(status(page)).toHaveText("24 postings found, page 1 of 3");
  const box = page.getByRole("textbox", { name: "Search postings" });
  await box.focus();
  await page.keyboard.type("dbt");
  await page.keyboard.press("Enter");
  await expect(status(page)).toHaveText("2 postings found, page 1 of 1");
  await expect(page).toHaveURL(/\?q=dbt$/);
  await page.keyboard.press("Escape");
  await expect(box).toHaveValue("");
  await expect(status(page)).toHaveText("24 postings found, page 1 of 3");

  async function tabTo(name: string) {
    let found = false;
    for (let i = 0; i < 8 && !found; i++) {
      await page.keyboard.press("Tab");
      found = await page.evaluate((text) => document.activeElement?.textContent === text, name);
    }
    expect(found).toBe(true);
  }

  await tabTo(isPhone(info.project.name) ? "Filters" : "Remote (8)");
  const ring = await page.evaluate(() => {
    const style = getComputedStyle(document.activeElement as Element);
    return { width: style.outlineWidth, style: style.outlineStyle };
  });
  expect(ring).toEqual({ width: "3px", style: "solid" });
  await page.keyboard.press("Space");
  if (isPhone(info.project.name)) {
    await expect(page.getByRole("button", { name: "Filters" })).toHaveAttribute("aria-expanded", "true");
    await tabTo("Remote (8)");
    await page.keyboard.press("Space");
  }
  await expect(page).toHaveURL(/remote=remote/);
  await expect(status(page)).toHaveText("8 postings found, page 1 of 1");
});

test("results are a list of links reachable with Tab", async ({ page }) => {
  await page.goto("/?q=dbt&sort=date");
  await expect(status(page)).toHaveText("2 postings found, page 1 of 1");
  const list = page.locator("ul.result-list");
  await expect(list.locator("> li")).toHaveCount(2);
  await page.getByRole("link", { name: "Analytics Engineer" }).focus();
  await page.keyboard.press("Tab");
  const next = await page.evaluate(() => document.activeElement?.textContent);
  expect(next).toBe("Senior Data Engineer");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Senior Data Engineer");
});

test("the status line is a live region", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("status").filter({ hasText: "postings found" })).toHaveCount(1);
});
