import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { budgetTarget, category, paymentMethod, recurringRule, reimbursement, tag, transaction } from "@/db/schema";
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
      .values({
        householdId: ctx.householdId,
        name: input.name,
        icon: input.icon,
        parentId: input.parentId,
        sortOrder: sql`(select coalesce(max(${category.sortOrder}) + 1, 0) from ${category} where ${category.householdId} = ${ctx.householdId})`,
      })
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
    .orderBy(asc(paymentMethod.sortOrder), asc(paymentMethod.name));
}

export async function createPaymentMethod(db: Db, ctx: HouseholdContext, input: PaymentMethodInput) {
  const [row] = await db
    .insert(paymentMethod)
    .values({
      householdId: ctx.householdId,
      name: input.name,
      icon: input.icon,
      sortOrder: sql`(select coalesce(max(${paymentMethod.sortOrder}) + 1, 0) from ${paymentMethod} where ${paymentMethod.householdId} = ${ctx.householdId})`,
    })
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

/* ---------- Managing categories and cards (Settings) ---------- */

export type CatalogKind = "category" | "card";

/** Every category or card, archived ones last, with how many entries use each. */
export async function listCatalogForSettings(db: Db, ctx: HouseholdContext, kind: CatalogKind) {
  const t = kind === "category" ? category : paymentMethod;
  return db
    .select({
      id: t.id,
      name: t.name,
      archived: sql<boolean>`${t.archivedAt} is not null`,
      // Column names are spelled out: inside a select list Drizzle leaves them unqualified.
      entries: sql<string>`(select count(*) from "transaction" tx where tx.${sql.raw(kind === "category" ? "category_id" : "payment_method_id")} = ${sql.raw(kind === "category" ? '"category"' : '"payment_method"')}."id")`.mapWith(Number),
    })
    .from(t)
    .where(inHousehold(t, ctx))
    .orderBy(sql`${t.archivedAt} is not null`, asc(t.sortOrder), asc(t.name));
}
export type CatalogRow = Awaited<ReturnType<typeof listCatalogForSettings>>[number];

export async function renameCatalogItem(db: Db, ctx: HouseholdContext, kind: CatalogKind, id: string, name: string) {
  const t = kind === "category" ? category : paymentMethod;
  const rows = await db.update(t).set({ name, updatedAt: new Date() }).where(inHousehold(t, ctx, eq(t.id, id))).returning({ id: t.id });
  if (rows.length === 0) throw new NotFoundError(kind === "category" ? "Category" : "Card");
}

/** Archiving hides it from new entries; old entries keep it. Unarchiving brings it back. */
export async function setCatalogArchived(db: Db, ctx: HouseholdContext, kind: CatalogKind, id: string, archived: boolean) {
  const t = kind === "category" ? category : paymentMethod;
  const rows = await db
    .update(t)
    .set({ archivedAt: archived ? new Date() : null, updatedAt: new Date() })
    .where(inHousehold(t, ctx, eq(t.id, id)))
    .returning({ id: t.id });
  if (rows.length === 0) throw new NotFoundError(kind === "category" ? "Category" : "Card");
}

/** Saves a new order: each id's position in the list becomes its sort order. */
export async function reorderCatalog(db: Db, ctx: HouseholdContext, kind: CatalogKind, ids: string[]) {
  const t = kind === "category" ? category : paymentMethod;
  if (ids.length === 0) return;
  const cases = sql.join(
    ids.map((id, i) => sql`when ${id}::uuid then ${i}::int`),
    sql` `,
  );
  await db
    .update(t)
    .set({ sortOrder: sql`case ${t.id} ${cases} end` })
    .where(inHousehold(t, ctx, inArray(t.id, ids)));
}

/**
 * Moves everything from one category or card onto another (entries, recurring
 * items, budget targets, paybacks), then archives the one merged away.
 */
export async function mergeCatalogItems(db: Db, ctx: HouseholdContext, kind: CatalogKind, fromId: string, intoId: string) {
  if (fromId === intoId) throw new Error("Pick a different one to merge into");
  const t = kind === "category" ? category : paymentMethod;
  const label = kind === "category" ? "Category" : "Card";
  return db.transaction(async (tx) => {
    const found = await tx
      .select({ id: t.id })
      .from(t)
      .where(inHousehold(t, ctx, inArray(t.id, [fromId, intoId])));
    if (found.length !== 2) throw new NotFoundError(label);

    let moved = 0;
    if (kind === "category") {
      const rows = await tx
        .update(transaction)
        .set({ categoryId: intoId })
        .where(inHousehold(transaction, ctx, eq(transaction.categoryId, fromId)))
        .returning({ id: transaction.id });
      moved = rows.length;
      await tx.update(recurringRule).set({ categoryId: intoId }).where(inHousehold(recurringRule, ctx, eq(recurringRule.categoryId, fromId)));
      // Keep the target already set on the one merged into; otherwise carry this one over.
      const [existing] = await tx
        .select({ id: budgetTarget.id })
        .from(budgetTarget)
        .where(inHousehold(budgetTarget, ctx, eq(budgetTarget.categoryId, intoId)));
      if (existing) await tx.delete(budgetTarget).where(inHousehold(budgetTarget, ctx, eq(budgetTarget.categoryId, fromId)));
      else await tx.update(budgetTarget).set({ categoryId: intoId }).where(inHousehold(budgetTarget, ctx, eq(budgetTarget.categoryId, fromId)));
      await tx.update(category).set({ parentId: null }).where(inHousehold(category, ctx, eq(category.id, intoId), eq(category.parentId, fromId)));
      await tx.update(category).set({ parentId: intoId }).where(inHousehold(category, ctx, eq(category.parentId, fromId)));
    } else {
      const rows = await tx
        .update(transaction)
        .set({ paymentMethodId: intoId })
        .where(inHousehold(transaction, ctx, eq(transaction.paymentMethodId, fromId)))
        .returning({ id: transaction.id });
      moved = rows.length;
      await tx.update(recurringRule).set({ paymentMethodId: intoId }).where(inHousehold(recurringRule, ctx, eq(recurringRule.paymentMethodId, fromId)));
      await tx.update(reimbursement).set({ paymentMethodId: intoId }).where(inHousehold(reimbursement, ctx, eq(reimbursement.paymentMethodId, fromId)));
    }
    await tx.update(t).set({ archivedAt: new Date(), updatedAt: new Date() }).where(inHousehold(t, ctx, eq(t.id, fromId)));
    await tx.update(t).set({ archivedAt: null }).where(inHousehold(t, ctx, eq(t.id, intoId)));
    return { moved };
  });
}

/** Starter categories for a brand-new household (not used for the migrated one). */
export const STARTER_CATEGORIES = ["Groceries", "Dining", "Housing", "Utilities", "Transportation", "Health", "Entertainment", "Gifts", "Salary"] as const;

export async function seedStarterCatalog(db: Db, ctx: HouseholdContext) {
  await db.insert(category).values(STARTER_CATEGORIES.map((name, i) => ({ householdId: ctx.householdId, name, sortOrder: i })));
  await db.insert(paymentMethod).values([
    { householdId: ctx.householdId, name: "Credit card", sortOrder: 0 },
    { householdId: ctx.householdId, name: "Debit card", sortOrder: 1 },
    { householdId: ctx.householdId, name: "Cash", sortOrder: 2 },
  ]);
  // Tag one-off big purchases with this to keep them out of monthly spending.
  await db.insert(tag).values({ householdId: ctx.householdId, name: "Big purchase", excludeFromSpending: true });
}
