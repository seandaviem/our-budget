import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

async function addRule(page: Page, title: string, amount: string, category: string, opts: { varies?: boolean } = {}) {
  await page.getByRole("button", { name: "New recurring item" }).click();
  const sheet = page.getByRole("dialog", { name: "New recurring item" });
  await sheet.getByLabel("Amount", { exact: true }).fill(amount);
  await sheet.getByLabel("What is it?").fill(title);
  await sheet.getByLabel("Category").selectOption({ label: category });
  if (opts.varies) await sheet.getByLabel(/The amount changes each time/).check();
  await sheet.getByRole("button", { name: "Add recurring item" }).click();
  await expect(sheet).toBeHidden();
}

test("recurring: set up, review on the dashboard, log, skip, log all, pause and delete", async ({ newUserPage: page }) => {
  await page.goto("/onboarding");
  await page.getByLabel("Household name").fill("Recurring household");
  await page.getByRole("button", { name: "Create household" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.goto("/recurring");
  await expect(page.getByText("You're all caught up")).toBeVisible();
  await addRule(page, "Electric bill", "80", "Utilities", { varies: true });
  await addRule(page, "Netflix", "15.49", "Entertainment");
  await addRule(page, "Spotify", "11.99", "Entertainment");

  // Each starts today, so it's ready to log, and the dashboard says so.
  const due = page.getByRole("list", { name: "Ready to log" });
  await expect(due.getByRole("listitem")).toHaveCount(3);
  await expect(due.getByText("Amount varies")).toBeVisible();
  await page.goto("/dashboard");
  await page.getByRole("link", { name: /3 recurring payments are ready to log/ }).click();
  await expect(page).toHaveURL(/\/recurring$/);

  // Change this month's amount, then log it.
  await due.getByLabel("Electric bill amount").fill("92.40");
  await due.getByRole("button", { name: "Log Electric bill" }).click();
  await expect(due.getByRole("listitem")).toHaveCount(2);

  // Skip one; log the rest together.
  await due.getByRole("button", { name: "Skip Spotify" }).click();
  await expect(due.getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("button", { name: /^Log all/ })).toHaveCount(0);
  await due.getByRole("button", { name: "Log Netflix" }).click();
  await expect(page.getByText("You're all caught up")).toBeVisible();

  // They come up again next month.
  const upcoming = page.getByRole("region", { name: "Coming up" });
  await expect(upcoming.getByText(/Netflix/)).toBeVisible();

  await page.goto("/dashboard");
  await expect(page.getByTestId("stat-spending")).toHaveText("$107.89");
  await expect(page.getByRole("link", { name: /ready to log/ })).toHaveCount(0);

  // Pause one, then delete another; logged entries stay.
  await page.goto("/recurring");
  const all = page.getByRole("list", { name: "All recurring items" });
  await all.getByRole("button", { name: /^Spotify/ }).click();
  await page.getByRole("dialog", { name: "Edit recurring item" }).getByRole("button", { name: "Pause" }).click();
  await expect(all.getByRole("button", { name: /^Spotify/ })).toContainText("Paused");
  await all.getByRole("button", { name: /^Netflix/ }).click();
  await page.getByRole("dialog", { name: "Edit recurring item" }).getByRole("button", { name: "Delete recurring item" }).click();
  await expect(all.getByRole("button", { name: /^Netflix/ })).toHaveCount(0);
  await page.goto("/dashboard");
  await expect(page.getByTestId("stat-spending")).toHaveText("$107.89");
});

test("recurring: log all at once, and 'Repeats' on a new entry", async ({ newUserPage: page }) => {
  await page.goto("/onboarding");
  await page.getByLabel("Household name").fill("Log all household");
  await page.getByRole("button", { name: "Create household" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.goto("/recurring");
  await addRule(page, "Rent", "1500", "Housing");
  await addRule(page, "Internet", "60", "Utilities");
  await page.getByRole("button", { name: "Log all 2 · $1,560.00" }).click();
  await expect(page.getByText("You're all caught up")).toBeVisible();

  // An entry set to repeat is logged now and shows up under Recurring for next time.
  await page.goto("/add");
  await page.getByLabel("Amount", { exact: true }).fill("45");
  await page.getByLabel("What was it?").fill("Gym");
  await page.getByLabel("Category").selectOption({ label: "Health" });
  await page.getByLabel("Repeats").selectOption({ label: "Every month" });
  await page.getByRole("button", { name: "Save entry" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByTestId("stat-spending")).toHaveText("$1,605.00");
  await page.goto("/recurring");
  await expect(page.getByRole("list", { name: "All recurring items" }).getByRole("button", { name: /^Gym\b.*Every month.*\$45\.00/ })).toBeVisible();
});
