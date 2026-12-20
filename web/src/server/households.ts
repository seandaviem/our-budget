import { and, asc, eq } from "drizzle-orm";
import { member, organization } from "@/db/schema";
import type { Db } from "@/db/types";
import type { HouseholdContext } from "./scope";

const ROLES = new Set(["owner", "admin", "member"]);

function toRole(role: string): HouseholdContext["role"] {
  // Better Auth stores multiple roles comma-separated; take the strongest.
  const roles = role.split(",").map((r) => r.trim());
  if (roles.includes("owner")) return "owner";
  if (roles.includes("admin")) return "admin";
  if (roles.every((r) => ROLES.has(r))) return "member";
  return "member";
}

/**
 * Resolves the household a user is acting in.
 *
 * The session's active household is only a preference: membership is always
 * re-checked against the member table, so a stale or forged session value can
 * never open another household. Falls back to the user's oldest membership.
 * Returns null when the user belongs to no household yet.
 */
export async function resolveHousehold(
  db: Db,
  userId: string,
  activeHouseholdId: string | null | undefined,
): Promise<HouseholdContext | null> {
  if (activeHouseholdId) {
    const [active] = await db
      .select({ role: member.role })
      .from(member)
      .where(and(eq(member.userId, userId), eq(member.organizationId, activeHouseholdId)))
      .limit(1);
    if (active) return { userId, householdId: activeHouseholdId, role: toRole(active.role) };
  }

  const [first] = await db
    .select({ householdId: member.organizationId, role: member.role })
    .from(member)
    .where(eq(member.userId, userId))
    .orderBy(asc(member.createdAt))
    .limit(1);
  return first ? { userId, householdId: first.householdId, role: toRole(first.role) } : null;
}

export async function listHouseholds(db: Db, userId: string) {
  return db
    .select({ id: organization.id, name: organization.name, role: member.role })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(eq(member.userId, userId))
    .orderBy(asc(organization.name));
}

export async function getHouseholdName(db: Db, ctx: HouseholdContext): Promise<string> {
  const [row] = await db
    .select({ name: organization.name })
    .from(organization)
    .where(eq(organization.id, ctx.householdId))
    .limit(1);
  return row?.name ?? "Household";
}
