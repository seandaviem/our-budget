import { expect, test } from "./fixtures";

test("fast add: autofill, last card, tags, splits, paybacks and log again", async ({ newUserPage: page }) => {
  await page.goto("/onboarding");
  await page.getByLabel("Household name").fill("Fast add household");
  await page.getByRole("button", { name: "Create household" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  // First entry, with a new tag.
  await page.goto("/add");
  await page.getByLabel("Amount", { exact: true }).fill("6.50");
  await page.getByLabel("What was it?").fill("Blue Bottle Coffee");
  await page.getByLabel("Category").selectOption({ label: "Dining" });
  await page.getByLabel("Paid with").selectOption({ label: "Debit card" });
  await page.getByRole("button", { name: "+ Notes, tags" }).click();
  await page.getByLabel("New tag").fill("Treats");
  await page.getByRole("button", { name: "Add tag" }).click();
  await expect(page.getByRole("button", { name: "Treats", pressed: true })).toBeVisible();
  await page.getByRole("button", { name: "Save and add another" }).click();
  await expect(page.getByLabel("Amount", { exact: true })).toHaveValue("");

  // The card used last is filled in on the next entry.
  await expect(page.getByLabel("Paid with")).toHaveValue(/.+/);
  await expect(page.getByLabel("Paid with").locator("option:checked")).toHaveText("Debit card");

  // Typing part of a past title offers it, and picking it fills in the rest.
  await page.getByLabel("What was it?").fill("blue");
  await page.getByRole("listbox", { name: "Past entries" }).getByRole("button", { name: /Blue Bottle Coffee/ }).click();
  await expect(page.getByLabel("What was it?")).toHaveValue("Blue Bottle Coffee");
  await expect(page.getByLabel("Amount", { exact: true })).toHaveValue("6.50");
  await expect(page.getByLabel("Category").locator("option:checked")).toHaveText("Dining");
  await expect(page.getByRole("status").filter({ hasText: "Filled in from your usual" })).toBeVisible();
  await page.getByLabel("Amount", { exact: true }).fill("");

  // Split a purchase across two categories.
  await page.getByLabel("Amount", { exact: true }).fill("150");
  await page.getByLabel("What was it?").fill("Costco");
  await page.getByRole("button", { name: /Split across categories/ }).click();
  const split = page.getByRole("region", { name: "Split across categories" });
  await split.getByLabel("Part 1 category").selectOption({ label: "Groceries" });
  await split.getByLabel("Part 1 amount").fill("100");
  await split.getByLabel("Part 2 category").selectOption({ label: "Housing" });
  await split.getByLabel("Part 2 amount").fill("40");
  await expect(split.getByText("$10.00 left")).toBeVisible();
  await split.getByLabel("Part 2 amount").fill("50");
  await expect(split.getByText("Adds up")).toBeVisible();
  await page.getByRole("button", { name: "Save and add another" }).click();
  await expect(page.getByLabel("Amount", { exact: true })).toHaveValue("");

  // Dinner split three ways: two friends owe their share.
  await page.getByLabel("Amount", { exact: true }).fill("90");
  await page.getByLabel("What was it?").fill("Dinner with friends");
  await page.getByLabel("Category").selectOption({ label: "Dining" });
  await page.getByRole("button", { name: /Paying me back/ }).click();
  const payback = page.getByRole("region", { name: "Paying me back" });
  await payback.getByRole("button", { name: "More people" }).click();
  await payback.getByLabel("Person 1 name").fill("Alex");
  await payback.getByLabel("Person 2 name").fill("Sam");
  await expect(payback.getByText("Your share is $30.00")).toBeVisible();
  await page.getByRole("button", { name: "Save entry" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  const list = page.getByRole("list", { name: "Recent entries" });
  await expect(list.getByRole("button", { name: /^Costco/ })).toHaveCount(2);
  await expect(list.getByText("Split")).toHaveCount(2);
  await expect(list.getByText("$60.00 expected back")).toBeVisible();
  await expect(page.getByTestId("stat-owed")).toHaveText("$60.00");

  // Mark one payback as paid from the entry.
  await list.getByRole("button", { name: /^Dinner with friends/ }).click();
  const sheet = page.getByRole("dialog", { name: "Edit entry" });
  const paybacks = sheet.getByRole("region", { name: "Paybacks" });
  await expect(paybacks.getByText("$30.00 from Alex")).toBeVisible();
  await paybacks.getByRole("listitem").filter({ hasText: "Alex" }).getByRole("button", { name: "Mark paid" }).click();
  await expect(paybacks.getByRole("listitem").filter({ hasText: "Alex" }).getByText("Paid back")).toBeVisible();
  await expect(page.getByTestId("stat-owed")).toHaveText("$30.00");

  // Log again opens a new entry filled in from this one, dated today.
  await sheet.getByRole("link", { name: "Log again" }).click();
  await expect(page).toHaveURL(/\/add\?from=/);
  await expect(page.getByLabel("What was it?")).toHaveValue("Dinner with friends");
  await expect(page.getByLabel("Amount", { exact: true })).toHaveValue("90.00");
  await expect(page.getByRole("button", { name: /^Date\W+Today/ })).toBeVisible();
});
