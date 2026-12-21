import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/** Runs axe (WCAG 2.2 A and AA) on what's on screen and fails with a readable list. */
async function audit(page: Page, label: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
  const report = violations.map((v) => `${label}: [${v.impact}] ${v.id}: ${v.help}\n${v.nodes.map((n) => `    ${n.target.join(" ")}  ${n.failureSummary?.split("\n")[1]?.trim() ?? ""}`).join("\n")}`);
  expect.soft(report, report.join("\n")).toEqual([]);
}

async function seed(page: Page) {
  await page.goto("/onboarding");
  await audit(page, "onboarding");
  await page.getByLabel("Household name").fill("A11y household");
  await page.getByRole("button", { name: "Create household" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/add/bulk");
  await page.waitForLoadState("networkidle");
  await page.locator('[data-cell="0:date"]').evaluate((el) => {
    const d = new DataTransfer();
    const m = new Date().toISOString().slice(0, 8);
    d.setData("text/plain", `${m}01\tWhole Foods\t88.10\texpense\tgroceries\tCredit card\tweekly shop\n${m}02\tParking\t12\t\tTransportation\n${m}01\tPaycheck\t4200\tincome\tSalary`);
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true }));
  });
  await page.getByRole("button", { name: "Save 3 entries" }).click();
  await expect(page).toHaveURL(/\/activity$/);
}

for (const scheme of ["light", "dark"] as const) {
  test(`accessibility audit, ${scheme}`, async ({ newUserPage: page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await seed(page);

    for (const path of ["/dashboard", "/activity", "/activity?type=expense&q=whole", "/add", "/add/bulk", "/recurring", "/settings"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await audit(page, path);
    }

    await page.goto("/dashboard");
    await page.getByRole("link", { name: /^Groceries/ }).filter({ visible: true }).first().click();
    await expect(page).toHaveURL(/\/dashboard\/groceries(\?|$)/);
    await page.waitForLoadState("networkidle");
    await audit(page, "category page");

    await page.goto("/activity");
    await page.getByRole("button", { name: /^Whole Foods\b/ }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await audit(page, "entry sheet");
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: /^Filters/ }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await audit(page, "filter sheet");
  });
}

test("accessibility audit, sign-in", async ({ page }) => {
  await page.goto("/sign-in");
  await audit(page, "sign-in");
});
