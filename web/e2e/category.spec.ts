import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

async function seed(page: Page) {
  await page.goto("/onboarding");
  await page.getByLabel("Household name").fill("Drill-down household");
  await page.getByRole("button", { name: "Create household" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/add/bulk");
  await page.waitForLoadState("networkidle");
  // All in this month, so they show on the dashboard's default view.
  await page.locator('[data-cell="0:date"]').evaluate((el) => {
    const d = new DataTransfer();
    const m = new Date().toISOString().slice(0, 8);
    d.setData(
      "text/plain",
      [
        `${m}01\tWhole Foods\t100\texpense\tGroceries\tCredit card`,
        `${m}02\twhole foods \t50\texpense\tGroceries\tDebit card`,
        `${m}03\tFarmers market\t30\texpense\tGroceries\tCash`,
        `${m}04\tSushi Ko\t60\texpense\tDining\tCredit card`,
        `${m}01\tPaycheck\t3000\tincome\tSalary`,
      ].join("\n"),
    );
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true }));
  });
  await page.getByRole("button", { name: "Save 5 entries" }).click();
  await expect(page).toHaveURL(/\/activity$/);
}

test("dashboard: top spending, card filter, and a category's own page", async ({ newUserPage: page }) => {
  await seed(page);
  await page.goto("/dashboard");

  // Top spending groups the same item however it was typed.
  const top = page.getByRole("list", { name: "Top spending by item" });
  await expect(top.getByRole("listitem").first()).toContainText("whole foods");
  await expect(top.getByRole("listitem").first()).toContainText("$150.00");
  await expect(top.getByRole("listitem").first()).toContainText("2 times · Groceries");

  // One card at a time.
  await page.getByRole("combobox", { name: "Filter by card" }).selectOption({ label: "Credit card" });
  await expect(page).toHaveURL(/card=/);
  await expect(page.getByTestId("stat-spending")).toHaveText("$160.00");
  await page.getByRole("combobox", { name: "Filter by card" }).selectOption({ label: "All cards" });
  await expect(page.getByTestId("stat-spending")).toHaveText("$240.00");

  // Open a category.
  await page.getByRole("link", { name: /^Groceries/ }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/dashboard\/groceries(\?|$)/);
  await expect(page.getByTestId("cat-total")).toHaveText("$180.00");
  await expect(page.getByTestId("cat-count")).toHaveText("3");
  const items = page.getByRole("list", { name: "Top items in Groceries" });
  await expect(items.getByRole("listitem")).toHaveCount(2);
  await expect(items.getByRole("listitem").first()).toContainText("2 times · about $75.00 each");
  await expect(page.getByRole("list", { name: "Groceries by card" }).getByRole("listitem")).toHaveCount(3);
  await expect(page.getByRole("list", { name: "Biggest in Groceries" }).getByRole("button").first()).toContainText("Whole Foods");

  // The card filter works here too, and keeps you on the category.
  await page.getByRole("combobox", { name: "Filter by card" }).selectOption({ label: "Debit card" });
  await expect(page.getByTestId("cat-total")).toHaveText("$50.00");
  await page.getByRole("combobox", { name: "Filter by card" }).selectOption({ label: "All cards" });
  await expect(page.getByTestId("cat-total")).toHaveText("$180.00");

  // An item opens Activity, filtered to it.
  await items.getByRole("link").first().click();
  await expect(page).toHaveURL(/\/activity\?q=whole/);
  await expect(page.getByTestId("activity-summary")).toHaveText("2 entries · $150.00 spent");

  // And back to the dashboard from a category.
  await page.goBack();
  await page.getByRole("link", { name: "Dashboard", exact: true }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/dashboard$/);
});
