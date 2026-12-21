import { and, eq, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";

/**
 * Who is acting, and in which household. Every data-access function takes one;
 * none accepts a bare household id from a form or URL.
 */
export type HouseholdContext = {
  readonly userId: string;
  readonly householdId: string;
  readonly role: "owner" | "admin" | "member";
};

/** `household_id = ctx.householdId`, optionally AND-ed with more conditions. */
export function inHousehold(
  table: { householdId: PgColumn },
  ctx: HouseholdContext,
  ...conditions: (SQL | undefined)[]
): SQL {
  return and(eq(table.householdId, ctx.householdId), ...conditions) as SQL;
}

export class NotFoundError extends Error {
  constructor(what: string) {
    super(`${what} not found`);
    this.name = "NotFoundError";
  }
}

function hasPgCode(error: unknown, code: string): boolean {
  let current: unknown = error;
  for (let i = 0; i < 4 && current; i++) {
    if (typeof current === "object" && current !== null && "code" in current && (current as { code?: string }).code === code) {
      return true;
    }
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

/** Postgres foreign key violation, which for us means "that row isn't in your household". */
export function isForeignKeyViolation(error: unknown): boolean {
  return hasPgCode(error, "23503");
}

/** Postgres unique violation, e.g. restoring an entry that is already back. */
export function isUniqueViolation(error: unknown): boolean {
  return hasPgCode(error, "23505");
}
