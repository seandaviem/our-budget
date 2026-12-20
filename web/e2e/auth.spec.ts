import { expect, test } from "@playwright/test";

test("signed-out visitors are sent to sign in", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByRole("heading", { name: "Our Budget" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in with a passkey" })).toBeVisible();
});

test("a forged session cookie doesn't get past the server check", async ({ page, context }) => {
  await context.addCookies([{ name: "better-auth.session_token", value: "forged.value", domain: "localhost", path: "/" }]);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("the auth API rejects unknown sign-up methods", async ({ request }) => {
  const res = await request.post("/api/auth/sign-up/email", { data: { email: "x@example.com", password: "password1234", name: "x" } });
  expect(res.ok()).toBe(false);
});
