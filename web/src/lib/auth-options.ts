import type { BetterAuthOptions } from "better-auth";
import type { ServerEnv } from "./env";

/**
 * Options shared by the app's auth instance and the test-only instance used
 * to mint sessions in end-to-end tests, so both sign cookies the same way.
 */
export function authOptions(env: ServerEnv) {
  const google =
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? { google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET, prompt: "select_account" as const } }
      : {};

  return {
    appName: "Our Budget",
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    socialProviders: google,
    emailAndPassword: { enabled: false },
    session: {
      // 30 days, refreshed daily while in use.
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
      cookieCache: { enabled: true, maxAge: 5 * 60 },
    },
    account: { accountLinking: { enabled: true, trustedProviders: ["google"] } },
    advanced: { database: { generateId: () => crypto.randomUUID() } },
    telemetry: { enabled: false },
  } satisfies Partial<BetterAuthOptions>;
}
