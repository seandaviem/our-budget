import { expect, test } from "./fixtures";

test("a new user creates a household, logs entries and sees this month's totals", async ({ newUserPage: page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/onboarding$/);

  await page.getByLabel("Household name").fill("Test household");
  await page.getByRole("button", { name: "Create household" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByText("No entries yet")).toBeVisible();

  await page.getByRole("link", { name: "Add entry" }).click();
  await expect(page).toHaveURL(/\/add$/);

  // Validation errors show next to the field, without a reload.
  await page.getByRole("button", { name: "Save entry" }).click();
  await expect(page.getByText("Enter an amount greater than zero")).toBeVisible();
  await expect(page.getByText("Title is required")).toBeVisible();

  await page.getByLabel("Amount").fill("54.20");
  await page.getByLabel("What was it?").fill("Groceries run");
  await page.getByLabel("Category").selectOption({ label: "Groceries" });
  await page.getByLabel("Paid with").selectOption({ label: "Credit card" });
  await page.getByRole("button", { name: "+ Notes" }).click();
  await page.getByLabel("Notes").fill("Milk, eggs and coffee");
  await page.getByRole("button", { name: "Save and add another" }).click();
  // Stays on the form, cleared for the next entry.
  await expect(page.getByText("Entry saved")).toBeVisible();
  await expect(page).toHaveURL(/\/add$/);
  await expect(page.getByLabel("Amount")).toHaveValue("");

  // The amount field groups thousands as you type.
  await page.getByRole("radio", { name: "Income" }).check({ force: true });
  await page.getByLabel("Amount").pressSequentially("1000");
  await expect(page.getByLabel("Amount")).toHaveValue("1,000");
  await page.getByLabel("What was it?").fill("Paycheck");
  await page.getByLabel("Category").selectOption({ label: "Salary" });
  await page.getByRole("button", { name: /^Date\W+Today/ }).click();
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await page.getByRole("button", { name: "Save entry" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  const list = page.getByRole("list", { name: "Recent entries" });
  await expect(list.getByText("Paycheck")).toBeVisible();
  await expect(list.getByText("Groceries run")).toBeVisible();
  // Notes show in recent activity.
  await expect(list.getByText("Milk, eggs and coffee")).toBeVisible();
  await expect(page.getByTestId("stat-spending")).toHaveText("$54.20");
  await expect(page.getByTestId("stat-income")).toHaveText("$1,000.00");
  await expect(page.getByTestId("stat-net")).toHaveText("$945.80");

  // Tap an entry to open and edit it.
  await list.getByRole("button", { name: /^Groceries run/ }).click();
  const sheet = page.getByRole("dialog", { name: "Edit entry" });
  await expect(sheet.getByLabel("Amount")).toHaveValue("54.20");
  await sheet.getByLabel("Amount").fill("60");
  await sheet.getByRole("button", { name: "Save changes" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByTestId("stat-spending")).toHaveText("$60.00");

  // Delete, then undo from the toast.
  await list.getByRole("button", { name: /^Groceries run/ }).click();
  await page.getByRole("dialog", { name: "Edit entry" }).getByRole("button", { name: "Delete entry" }).click();
  await expect(list.getByText("Groceries run")).toHaveCount(0);
  await expect(page.getByTestId("stat-spending")).toHaveText("$0.00");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(list.getByText("Groceries run")).toBeVisible();
  await expect(page.getByTestId("stat-spending")).toHaveText("$60.00");
  await expect(list.getByText("Milk, eggs and coffee")).toBeVisible();
});

test("settings shows the account and passkey option", async ({ newUserPage: page }) => {
  await page.goto("/onboarding");
  await page.getByLabel("Household name").fill("Settings household");
  await page.getByRole("button", { name: "Create household" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.getByRole("link", { name: "Settings" }).first().click();
  await page.getByRole("radio", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(page.getByRole("button", { name: /Add a passkey/ })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
});
