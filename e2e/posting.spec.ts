import { expect, noOverflow, test } from "./helpers";

test("a posting page shows every field from the index", async ({ page }) => {
  await page.goto("/postings/fx-0002-data-engineer");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Senior Data Engineer");
  await expect(page.getByText("Sample Freight Group, Austin, TX")).toBeVisible();
  await expect(page.getByText("USD 130,000 to 160,000")).toBeVisible();
  await expect(page.getByText("6 years")).toBeVisible();
  await expect(page.getByText("2026-10-05")).toBeVisible();
  await expect(page.getByRole("list", { name: "Skills" }).getByRole("listitem")).toHaveText(["python", "sql", "airflow", "dbt"]);
  await expect(page.getByText("Own the batch pipelines that load freight events into the warehouse.")).toBeVisible();
  await expect(page).toHaveTitle("Senior Data Engineer at Sample Freight Group");
  await noOverflow(page);
});

test("the back link without a search goes to the home page", async ({ page }) => {
  await page.goto("/postings/fx-0002-data-engineer");
  await expect(page.getByRole("link", { name: "Back to search results" })).toHaveAttribute("href", "/");
});

test("the back link rebuilds the search from clean values only", async ({ page }) => {
  const from = encodeURIComponent("q=dbt&remote=moon&evil=1&page=2");
  await page.goto(`/postings/fx-0002-data-engineer?from=${from}`);
  await expect(page.getByRole("link", { name: "Back to search results" })).toHaveAttribute("href", "/?q=dbt&page=2");
});

for (const id of ["fx-9999-unknown", "BAD_ID", "short", "%2e%2e%2f%2e%2e", "fx-0002-data-engineer%00"]) {
  test(`id ${id} gives 404`, async ({ page }) => {
    const response = await page.goto(`/postings/${id}`);
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Posting not found");
    await expect(page).toHaveTitle("Posting not found");
  });
}

for (const path of ["/nowhere", "/postings", "/postings/fx-0002-data-engineer/extra", "/api/nowhere-page"]) {
  test(`path ${path} gives the page not found 404`, async ({ page }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page not found");
    await expect(page).toHaveTitle("Page not found");
    await expect(page.getByRole("link", { name: "Back to search" })).toHaveAttribute("href", "/");
  });
}
