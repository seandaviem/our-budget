import { passkey } from "@better-auth/passkey";
import { APIError, betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { organization } from "better-auth/plugins";
import { db } from "@/db/client";
import * as schema from "@/db/schema";
import { allowedEmails, serverEnv } from "@/lib/env";
import { authOptions } from "./auth-options";

const env = serverEnv();

/**
 * Better Auth, self-hosted in our own Postgres.
 *
 * - Sign-in: Google, then passkeys (Face ID / Touch ID) registered from settings.
 * - Households are Better Auth "organizations"; the session's
 *   `activeOrganizationId` is the household every query is scoped to.
 * - Only emails in ALLOWED_EMAILS can create an account.
 */
export const auth = betterAuth({
  ...authOptions(env),
  database: drizzleAdapter(db, { provider: "pg", schema }),
  databaseHooks: {
    user: {
      create: {
        before: async (user) => {
          if (!allowedEmails().has(user.email.toLowerCase())) {
            throw new APIError("FORBIDDEN", { message: "This email isn't invited to Our Budget." });
          }
          return { data: user };
        },
      },
    },
  },
  plugins: [
    organization({
      // A user may hold a shared household plus a personal budget, or join another family later.
      organizationLimit: 5,
      creatorRole: "owner",
    }),
    passkey({
      rpName: "Our Budget",
      rpID: env.PASSKEY_RP_ID,
    }),
    // Must stay last: lets server actions set auth cookies.
    nextCookies(),
  ],
});

export type Session = typeof auth.$Infer.Session;
