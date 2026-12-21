import { and, asc, eq, isNull } from "drizzle-orm";
import { category, paymentMethod, tag } from "@/db/schema";
import type { Db } from "@/db/types";
import type { CategoryInput, PaymentMethodInput } from "@/lib/validation/schemas";
import { inHousehold, isForeignKeyViolation, NotFoundError, type HouseholdContext } from "./scope";

export async function listCategories(db: Db, ctx: HouseholdContext, opts: { includeArchived?: boolean } = {}) {
  return db
    .select({ id: category.id, name: category.name, icon: category.icon, parentId: category.parentId, archivedAt: category.archivedAt })
    .from(category)
    .where(inHousehold(category, ctx, opts.includeArchived ? undefined : isNull(category.archivedAt)))
    .orderBy(asc(category.sortOrder), asc(category.name));
}

export async function createCategory(db: Db, ctx: HouseholdContext, input: CategoryInput) {
  try {
    const [row] = await db
      .insert(category)
      .values({ householdId: ctx.householdId, name: input.name, icon: input.icon, parentId: input.parentId })
      .returning({ id: category.id });
    return row;
  } catch (error) {
    if (isForeignKeyViolation(error)) throw new NotFoundError("Parent category");
    throw error;
  }
}

export async function archiveCategory(db: Db, ctx: HouseholdContext, id: string) {
  const rows = await db
    .update(category)
    .set({ archivedAt: new Date() })
    .where(inHousehold(category, ctx, eq(category.id, id)))
    .returning({ id: category.id });
  if (rows.length === 0) throw new NotFoundError("Category");
}

export async function listPaymentMethods(db: Db, ctx: HouseholdContext, opts: { includeArchived?: boolean } = {}) {
  return db
    .select({ id: paymentMethod.id, name: paymentMethod.name, icon: paymentMethod.icon, archivedAt: paymentMethod.archivedAt })
    .from(paymentMethod)
    .where(inHousehold(paymentMethod, ctx, opts.includeArchived ? undefined : isNull(paymentMethod.archivedAt)))
    .orderBy(asc(paymentMethod.name));
}

export async function createPaymentMethod(db: Db, ctx: HouseholdContext, input: PaymentMethodInput) {
  const [row] = await db
    .insert(paymentMethod)
    .values({ householdId: ctx.householdId, name: input.name, icon: input.icon })
    .returning({ id: paymentMethod.id });
  return row;
}

export async function archivePaymentMethod(db: Db, ctx: HouseholdContext, id: string) {
  const rows = await db
    .update(paymentMethod)
    .set({ archivedAt: new Date() })
    .where(and(inHousehold(paymentMethod, ctx), eq(paymentMethod.id, id)))
    .returning({ id: paymentMethod.id });
  if (rows.length === 0) throw new NotFoundError("Payment method");
}

/** Starter categories for a brand-new household (not used for the migrated one). */
export const STARTER_CATEGORIES = ["Groceries", "Dining", "Housing", "Utilities", "Transportation", "Health", "Entertainment", "Gifts", "Salary"] as const;

export async function seedStarterCatalog(db: Db, ctx: HouseholdContext) {
  await db.insert(category).values(STARTER_CATEGORIES.map((name, i) => ({ householdId: ctx.householdId, name, sortOrder: i })));
  await db.insert(paymentMethod).values([
    { householdId: ctx.householdId, name: "Credit card" },
    { householdId: ctx.householdId, name: "Debit card" },
    { householdId: ctx.householdId, name: "Cash" },
  ]);
  // Tag one-off big purchases with this to keep them out of monthly spending.
  await db.insert(tag).values({ householdId: ctx.householdId, name: "Big purchase", excludeFromSpending: true });
}
