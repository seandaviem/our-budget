import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

async function newHousehold(page: Page, name: string) {
  await page.goto("/onboarding");
  await page.getByLabel("Household name").fill(name);
  await page.getByRole("button", { name: "Create household" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

/** Pastes tab-separated text into a cell, the way a copy from a spreadsheet arrives. */
async function paste(page: Page, selector: string, text: string) {
  await page.locator(selector).evaluate((el, value) => {
    const data = new DataTransfer();
    data.setData("text/plain", value);
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, text);
}

test("bulk grid, search and filters, and CSV export", async ({ newUserPage: page, isMobile }) => {
  test.skip(isMobile, "The bulk-entry grid is for computers");
  await newHousehold(page, "Bulk household");

  await page.goto("/add/bulk");
  await page.getByLabel("Title, row 1").fill("Sushi Ko");
  await page.getByLabel("Amount, row 1").fill("42.50");
  await page.getByLabel("Category, row 1").selectOption({ label: "Dining" });
  await page.getByLabel("Notes, row 1").fill("with Jenn");
  // Enter moves down a row, in the same column.
  await page.getByLabel("Notes, row 1").press("Enter");
  await expect(page.getByLabel("Notes, row 2")).toBeFocused();

  // Paste three rows starting at row 2's date: date, title, amount, type, category.
  await paste(
    page,
    '[data-cell="1:date"]',
    "12/1/2026\tWhole Foods\t$88.10\texpense\tgroceries\n12/2/2026\tParking\t-12\t\tTransportation\n12/3/2026\tRefund\t20\tincome\tGifts\n",
  );
  await expect(page.getByLabel("Title, row 4")).toHaveValue("Refund");
  await expect(page.getByLabel("Category, row 2")).toHaveValue(/.+/);
  await expect(page.getByLabel("Type, row 4")).toHaveValue("income");
  await expect(page.getByRole("status").filter({ hasText: "4 entries" })).toContainText("$142.60 spent · $20.00 income");

  // A row with no category is flagged, and nothing saves.
  await page.getByLabel("Title, row 5").fill("Mystery");
  await page.getByLabel("Amount, row 5").fill("5");
  await page.getByRole("button", { name: "Save 5 entries" }).click();
  await expect(page.getByLabel("Category, row 5")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("Fix the highlighted cell")).toBeVisible();
  await page.getByRole("button", { name: "Remove row 5" }).click();
  await page.getByRole("button", { name: "Save 4 entries" }).click();
  await expect(page).toHaveURL(/\/activity$/);

  const summary = page.getByTestId("activity-summary");
  await expect(summary).toHaveText("4 entries · $142.60 spent · $20.00 income");

  // Search titles and notes as you type.
  await page.getByLabel("Search entries").fill("jenn");
  await expect(page).toHaveURL(/q=jenn/);
  await expect(summary).toHaveText("1 entry · $42.50 spent");
  await expect(page.getByRole("button", { name: /^Sushi Ko\b/ })).toBeVisible();
  await page.getByLabel("Search entries").fill("");
  await expect(summary).toHaveText(/^4 entries/);

  // Filters live in a sheet, and show as chips you can remove.
  await page.getByRole("button", { name: "Filters" }).click();
  const sheet = page.getByRole("dialog", { name: "Filters" });
  await sheet.getByRole("button", { name: "Spending" }).click();
  await sheet.getByLabel("From").fill("2026-12-01");
  await sheet.getByLabel("To").fill("2026-12-02");
  await sheet.getByRole("button", { name: "Show entries" }).click();
  await expect(sheet).toBeHidden();
  await expect(summary).toHaveText("2 entries · $100.10 spent");
  const chips = page.getByRole("list", { name: "Filters on" });
  await expect(chips.getByRole("button", { name: "Remove filter: Spending" })).toBeVisible();

  // Export the filtered view.
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Export CSV" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^budget-entries-\d{4}-\d{2}-\d{2}\.csv$/);
  const csv = (await readFile((await download.path())!, "utf8")).replace(/^\uFEFF/, "");
  const lines = csv.trim().split("\r\n");
  expect(lines[0]).toBe("Date,Type,Title,Amount,Category,Card,Tags,Notes,Paid back,Still owed,Split");
  expect(lines).toHaveLength(3);
  expect(lines[1]).toMatch(/^2026-12-02,Expense,Parking,12\.00,Transportation,/);
  expect(lines[2]).toMatch(/^2026-12-01,Expense,Whole Foods,88\.10,Groceries,/);

  await chips.getByRole("button", { name: "Clear filters" }).click();
  await expect(summary).toHaveText(/^4 entries/);
});

test("manage categories and cards: add, reorder, rename, merge, archive", async ({ newUserPage: page }) => {
  await newHousehold(page, "Catalog household");
  await page.goto("/settings");
  const categories = page.getByRole("list", { name: "Categories" });

  await page.getByLabel("New category name").fill("Restaurants");
  await page.getByRole("button", { name: "Add" }).first().click();
  await expect(categories.getByRole("button", { name: "Edit Restaurants" })).toBeVisible();

  // New ones go last; move it up one.
  await expect(categories.getByRole("listitem").last()).toContainText("Restaurants");
  await categories.getByRole("button", { name: "Move Restaurants up" }).click();
  await expect(categories.getByRole("listitem").last()).not.toContainText("Restaurants");
  // The list moves at once; wait for the save to finish before reloading.
  await expect(categories.getByRole("button", { name: "Move Restaurants down" })).toBeEnabled();
  await page.reload();
  await expect(page.getByRole("list", { name: "Categories" }).getByRole("listitem").last()).not.toContainText("Restaurants");

  // Log something under Dining, then merge Dining into Restaurants.
  await page.goto("/add");
  await page.getByLabel("Amount", { exact: true }).fill("30");
  await page.getByLabel("What was it?").fill("Tacos");
  await page.getByLabel("Category").selectOption({ label: "Dining" });
  await page.getByRole("button", { name: "Save entry" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.goto("/settings");
  await page.getByRole("list", { name: "Categories" }).getByRole("button", { name: "Edit Dining" }).click();
  const sheet = page.getByRole("dialog", { name: "Edit category" });
  await expect(sheet).toContainText("1 entry");
  await sheet.getByLabel("Merge into", { exact: true }).selectOption({ label: "Restaurants" });
  await sheet.getByRole("button", { name: "Merge", exact: true }).click();
  await sheet.getByRole("button", { name: "Yes, merge" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("list", { name: "Categories" }).getByRole("button", { name: "Edit Dining" })).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Categories" }).getByRole("button", { name: "Edit Restaurants" })).toContainText("1 entry");

  // Merged-away ones are archived, and can come back.
  await page.getByText("Archived (1)").first().click();
  await page.getByRole("button", { name: "Unarchive" }).click();
  await expect(page.getByRole("list", { name: "Categories" }).getByRole("button", { name: "Edit Dining" })).toBeVisible();

  // Rename and archive a card.
  const cards = page.getByRole("list", { name: "Cards" });
  await cards.getByRole("button", { name: "Edit Cash" }).click();
  const cardSheet = page.getByRole("dialog", { name: "Edit card" });
  await cardSheet.getByLabel("Name").fill("Cash on hand");
  await cardSheet.getByRole("button", { name: "Save" }).click();
  await expect(cards.getByRole("button", { name: "Edit Cash on hand" })).toBeVisible();
  await cards.getByRole("button", { name: "Edit Cash on hand" }).click();
  await page.getByRole("dialog", { name: "Edit card" }).getByRole("button", { name: "Archive Cash on hand" }).click();
  await expect(cards.getByRole("button", { name: "Edit Cash on hand" })).toHaveCount(0);

  // The add form no longer offers it.
  await page.goto("/add");
  await expect(page.getByLabel("Paid with").locator("option", { hasText: "Cash on hand" })).toHaveCount(0);
});

test("installable: manifest and icons are served", async ({ request }) => {
  const res = await request.get("/manifest.webmanifest");
  expect(res.ok()).toBe(true);
  const manifest = await res.json();
  expect(manifest).toMatchObject({ name: "Our Budget", display: "standalone", start_url: "/dashboard" });
  for (const icon of manifest.icons) expect((await request.get(icon.src)).ok()).toBe(true);
  expect((await request.get("/apple-icon.png")).ok()).toBe(true);
});
