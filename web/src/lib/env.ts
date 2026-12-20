import { z } from "zod";

/**
 * Server-side environment, validated once at first use so a missing secret
 * fails loudly instead of surfacing as a confusing auth or database error.
 */
const serverEnvSchema = z.object({
  DATABASE_URL: z.string().url(),
  BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
  BETTER_AUTH_URL: z.string().url().optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  /** Comma-separated emails allowed to create an account. Empty means nobody new can sign up. */
  ALLOWED_EMAILS: z.string().default(""),
  /** Passkey relying party id, e.g. "our-budget.vercel.app". Defaults to the host of BETTER_AUTH_URL. */
  PASSKEY_RP_ID: z.string().optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cached: ServerEnv | undefined;

export function serverEnv(): ServerEnv {
  if (!cached) {
    const parsed = serverEnvSchema.safeParse(process.env);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
      throw new Error(`Invalid server environment: ${issues}`);
    }
    cached = parsed.data;
  }
  return cached;
}

export function allowedEmails(raw: string = serverEnv().ALLOWED_EMAILS): Set<string> {
  return new Set(
    raw
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
}
