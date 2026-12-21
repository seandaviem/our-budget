import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

async function addEntry(page: Page, opts: { title: string; amount: string; category: string; income?: boolean; tag?: string; lastMonth?: boolean }) {
  await page.goto("/add");
  if (opts.income) await page.getByRole("radio", { name: "Income" }).check({ force: true });
  await page.getByLabel("Amount", { exact: true }).fill(opts.amount);
  await page.getByLabel("What was it?").fill(opts.title);
  await page.getByLabel("Category").selectOption({ label: opts.category });
  if (opts.lastMonth) {
    await page.getByRole("button", { name: /^Date, / }).click();
    await page.getByRole("button", { name: /Previous Month/i }).click();
    await page.getByRole("gridcell", { name: "15" }).first().click();
  }
  if (opts.tag) {
    await page.getByRole("button", { name: "+ Notes, tags" }).click();
    await page.getByRole("button", { name: opts.tag }).click();
  }
  await page.getByRole("button", { name: "Save entry" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test("dashboard: periods, big purchases, chart table, targets and paybacks", async ({ newUserPage: page }) => {
  await page.goto("/onboarding");
  await page.getByLabel("Household name").fill("Dashboard household");
  await page.getByRole("button", { name: "Create household" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await addEntry(page, { title: "Paycheck", amount: "5000", category: "Salary", income: true });
  await addEntry(page, { title: "Groceries", amount: "120", category: "Groceries" });
  await addEntry(page, { title: "Groceries last month", amount: "80", category: "Groceries", lastMonth: true });
  await addEntry(page, { title: "New TV", amount: "900", category: "Entertainment", tag: "Big purchase" });

  // Big purchases are left out of spending until you include them.
  await expect(page.getByTestId("stat-spending")).toHaveText("$120.00");
  await expect(page.getByText("Big purchases (left out)")).toBeVisible();
  await page.getByLabel("Include big purchases").check();
  await expect(page).toHaveURL(/big=1/);
  await expect(page.getByTestId("stat-spending")).toHaveText("$1,020.00");
  await page.getByLabel("Include big purchases").uncheck();
  await expect(page.getByTestId("stat-spending")).toHaveText("$120.00");

  // Year and all time include last month too.
  const periods = page.getByRole("navigation", { name: "Period" });
  await periods.getByRole("link", { name: "Year" }).click();
  await expect(page).toHaveURL(/period=year/);
  const year = new Date().getFullYear();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(String(year));
  await periods.getByRole("link", { name: "All time" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "All time" })).toBeVisible();
  await expect(page.getByTestId("stat-spending")).toHaveText("$200.00");
  await periods.getByRole("link", { name: "Month" }).click();
  await expect(page.getByTestId("stat-spending")).toHaveText("$120.00");

  // The chart has a table view with the same numbers.
  await page.getByText("Show as a table").click();
  const monthName = new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" });
  await expect(page.getByRole("row", { name: new RegExp(`^${monthName} \\$5,000\\.00 \\$120\\.00`) })).toBeVisible();

  // Groceries has history, so it can take its average as a target in one tap.
  await page.getByRole("button", { name: "Use averages" }).click();
  await expect(page.getByText("Set 1 target from your averages")).toBeVisible();
  await expect(page.getByRole("button", { name: "Use averages" })).toHaveCount(0);

  // Then change it by hand.
  await page.getByRole("button", { name: "Edit targets" }).click();
  const sheet = page.getByRole("dialog", { name: "Monthly targets" });
  await sheet.getByLabel("Groceries monthly target").fill("100");
  await sheet.getByRole("button", { name: "Save targets" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText("120%").filter({ visible: true })).toBeVisible();

  // A payback shows under Owed to you, and one tap marks it paid.
  await page.goto("/add");
  await page.getByLabel("Amount", { exact: true }).fill("60");
  await page.getByLabel("What was it?").fill("Concert tickets");
  await page.getByLabel("Category").selectOption({ label: "Entertainment" });
  await page.getByRole("button", { name: /Paying me back/ }).click();
  await page.getByLabel("Person 1 name").fill("Sam");
  await page.getByRole("button", { name: "Save entry" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  const owed = page.getByRole("list", { name: "Owed to you" });
  await expect(owed.getByText("Sam")).toBeVisible();
  await expect(page.getByTestId("stat-owed")).toHaveText("$30.00");
  // Tapping it opens the entry it came from.
  await owed.getByRole("button", { name: /Open Concert tickets/ }).click();
  const entry = page.getByRole("dialog", { name: "Edit entry" });
  await expect(entry.getByLabel("What was it?")).toHaveValue("Concert tickets");
  await expect(entry.getByRole("region", { name: "Paybacks" }).getByText("$30.00 from Sam")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(entry).toBeHidden();
  await owed.getByRole("button", { name: /Mark \$30\.00 from Sam/ }).click();
  await expect(page.getByTestId("stat-owed")).toHaveText("$0.00");
  await expect(page.getByText("Nobody owes you anything")).toBeVisible();
});
