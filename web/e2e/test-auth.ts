import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { organization, testUtils } from "better-auth/plugins";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "../src/db/schema";
import { authOptions } from "../src/lib/auth-options";

/**
 * A test-only Better Auth instance sharing the app's secret and database, used
 * to create users and sign them in without Google. Never imported by the app.
 */
export function createTestAuth() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = drizzle({ client: pool, schema });
  const auth = betterAuth({
    ...authOptions({
      DATABASE_URL: process.env.DATABASE_URL!,
      BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET!,
      BETTER_AUTH_URL: process.env.BETTER_AUTH_URL ?? "http://localhost:3100",
      ALLOWED_EMAILS: "",
    }),
    database: drizzleAdapter(db, { provider: "pg", schema }),
    plugins: [organization(), testUtils()],
  });
  return { auth, close: () => pool.end() };
}

/** Creates a fresh user and returns Playwright cookies for a signed-in session. */
export async function signedInCookies(email: string) {
  const { auth, close } = createTestAuth();
  try {
    const test = (await auth.$context).test;
    const user = await test.saveUser(test.createUser({ email, name: email.split("@")[0] }));
    const cookies = await test.getCookies({ userId: user.id, domain: "localhost" });
    return cookies.map((c) => ({ ...c, expires: c.expires ?? -1, sameSite: c.sameSite ?? ("Lax" as const) }));
  } finally {
    await close();
  }
}
