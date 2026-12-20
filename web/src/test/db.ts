import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "@/db/schema";
import { member, organization, user } from "@/db/schema";
import type { Db } from "@/db/types";
import type { HouseholdContext } from "@/server/scope";

/**
 * A real Postgres (PGlite, in-process) with the app's actual migrations applied,
 * so tests exercise the same constraints production enforces.
 */
export async function createTestDb(): Promise<{ db: Db; close: () => Promise<void> }> {
  const client = new PGlite();
  const db = drizzle({ client, schema });
  await migrate(db, { migrationsFolder: new URL("../../drizzle", import.meta.url).pathname });
  return { db: db as unknown as Db, close: () => client.close() };
}

let seq = 0;

/** Creates a user and a household they own, returning the household context. */
export async function createHousehold(db: Db, name = "Household"): Promise<HouseholdContext> {
  seq += 1;
  const userId = crypto.randomUUID();
  const householdId = crypto.randomUUID();
  await db.insert(user).values({ id: userId, name: `User ${seq}`, email: `user${seq}-${userId}@example.com` });
  await db.insert(organization).values({ id: householdId, name, slug: `h-${householdId}`, createdAt: new Date() });
  await db.insert(member).values({ id: crypto.randomUUID(), organizationId: householdId, userId, role: "owner", createdAt: new Date() });
  return { userId, householdId, role: "owner" };
}
