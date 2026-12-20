import { loadEnvConfig } from "@next/env";
import { test as base, expect } from "@playwright/test";
import { signedInCookies } from "./test-auth";

loadEnvConfig(process.cwd());

/** A page signed in as a brand-new user with no household yet. */
export const test = base.extend<{ newUserPage: import("@playwright/test").Page }>({
  newUserPage: async ({ page, context }, provide, testInfo) => {
    const email = `e2e-${testInfo.project.name}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
    await context.addCookies(await signedInCookies(email));
    await provide(page);
  },
});

export { expect };
