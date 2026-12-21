import { and, desc, eq, gte, inArray, lte, notExists, sql } from "drizzle-orm";
import { category, paymentMethod, reimbursement, tag, transaction, transactionTag } from "@/db/schema";
import type { Db } from "@/db/types";
import { monthBounds } from "@/lib/dates";
import type { TransactionInput, TransactionUpdate } from "@/lib/validation/schemas";
import { inHousehold, isForeignKeyViolation, NotFoundError, type HouseholdContext } from "./scope";

function translate(error: unknown): never {
  // A composite foreign key failed: the category, card or tag isn't in this household.
  if (isForeignKeyViolation(error)) throw new NotFoundError("Category, payment method or tag");
  throw error;
}

export async function createTransaction(db: Db, ctx: HouseholdContext, input: TransactionInput) {
  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(transaction)
        .values({
          householdId: ctx.householdId,
          type: input.type,
          date: input.date,
          title: input.title,
          notes: input.notes,
          amountCents: input.amount,
          categoryId: input.categoryId,
          paymentMethodId: input.paymentMethodId,
          createdBy: ctx.userId,
        })
        .returning({ id: transaction.id });
      if (input.tagIds.length > 0) {
        await tx
          .insert(transactionTag)
          .values(input.tagIds.map((tagId) => ({ householdId: ctx.householdId, transactionId: row.id, tagId })));
      }
      return row;
    });
  } catch (error) {
    translate(error);
  }
}

export async function updateTransaction(db: Db, ctx: HouseholdContext, input: TransactionUpdate) {
  try {
    await db.transaction(async (tx) => {
      const rows = await tx
        .update(transaction)
        .set({
          type: input.type,
          date: input.date,
          title: input.title,
          notes: input.notes,
          amountCents: input.amount,
          categoryId: input.categoryId,
          paymentMethodId: input.paymentMethodId,
        })
        .where(inHousehold(transaction, ctx, eq(transaction.id, input.id)))
        .returning({ id: transaction.id });
      if (rows.length === 0) throw new NotFoundError("Transaction");
      await tx.delete(transactionTag).where(inHousehold(transactionTag, ctx, eq(transactionTag.transactionId, input.id)));
      if (input.tagIds.length > 0) {
        await tx
          .insert(transactionTag)
          .values(input.tagIds.map((tagId) => ({ householdId: ctx.householdId, transactionId: input.id, tagId })));
      }
    });
  } catch (error) {
    if (error instanceof NotFoundError) throw error;
    translate(error);
  }
}

/**
 * Everything a delete removes (the entry, its tags and reimbursements), so "Undo" can put
 * it back exactly, with the same ids and timestamps.
 */
export type DeletedTransaction = {
  transaction: typeof transaction.$inferSelect;
  tagIds: string[];
  reimbursements: (typeof reimbursement.$inferSelect)[];
};

export async function deleteTransaction(db: Db, ctx: HouseholdContext, id: string): Promise<DeletedTransaction> {
  return db.transaction(async (tx) => {
    const tags = await tx
      .select({ tagId: transactionTag.tagId })
      .from(transactionTag)
      .where(inHousehold(transactionTag, ctx, eq(transactionTag.transactionId, id)));
    const reimbursements = await tx
      .select()
      .from(reimbursement)
      .where(inHousehold(reimbursement, ctx, eq(reimbursement.transactionId, id)));
    const [row] = await tx
      .delete(transaction)
      .where(inHousehold(transaction, ctx, eq(transaction.id, id)))
      .returning();
    if (!row) throw new NotFoundError("Transaction");
    return { transaction: row, tagIds: tags.map((t) => t.tagId), reimbursements };
  });
}

/** Puts back an entry removed by `deleteTransaction`, always into the caller's household. */
export async function restoreTransaction(db: Db, ctx: HouseholdContext, deleted: DeletedTransaction) {
  const revive = <T extends { createdAt: Date | string; updatedAt: Date | string }>(row: T) => ({
    ...row,
    householdId: ctx.householdId,
    createdAt: new Date(row.createdAt),
    updatedAt: new Date(row.updatedAt),
  });
  try {
    await db.transaction(async (tx) => {
      await tx.insert(transaction).values(revive(deleted.transaction));
      if (deleted.tagIds.length > 0) {
        await tx
          .insert(transactionTag)
          .values(deleted.tagIds.map((tagId) => ({ householdId: ctx.householdId, transactionId: deleted.transaction.id, tagId })));
      }
      if (deleted.reimbursements.length > 0) {
        await tx.insert(reimbursement).values(deleted.reimbursements.map(revive));
      }
    });
  } catch (error) {
    translate(error);
  }
}

export async function getTransaction(db: Db, ctx: HouseholdContext, id: string) {
  const [row] = await db
    .select()
    .from(transaction)
    .where(inHousehold(transaction, ctx, eq(transaction.id, id)))
    .limit(1);
  return row ?? null;
}

export async function listTransactions(
  db: Db,
  ctx: HouseholdContext,
  opts: { from?: string; to?: string; limit?: number } = {},
) {
  return db
    .select({
      id: transaction.id,
      type: transaction.type,
      date: transaction.date,
      title: transaction.title,
      notes: transaction.notes,
      amountCents: transaction.amountCents,
      categoryId: transaction.categoryId,
      categoryName: category.name,
      paymentMethodId: transaction.paymentMethodId,
      paymentMethodName: paymentMethod.name,
      tagIds: sql<string[]>`coalesce((select array_agg(${transactionTag.tagId}) from ${transactionTag} where ${transactionTag.transactionId} = ${transaction.id}), '{}')`,
      reimbursedCents: sql<string>`coalesce((select sum(${reimbursement.amountCents}) from ${reimbursement} where ${reimbursement.transactionId} = ${transaction.id} and ${reimbursement.status} = 'received'), 0)`.mapWith(Number),
    })
    .from(transaction)
    .innerJoin(category, eq(category.id, transaction.categoryId))
    .leftJoin(paymentMethod, eq(paymentMethod.id, transaction.paymentMethodId))
    .where(
      inHousehold(
        transaction,
        ctx,
        opts.from ? gte(transaction.date, opts.from) : undefined,
        opts.to ? lte(transaction.date, opts.to) : undefined,
      ),
    )
    .orderBy(desc(transaction.date), desc(transaction.createdAt))
    .limit(Math.min(opts.limit ?? 50, 500));
}

export type TransactionRow = Awaited<ReturnType<typeof listTransactions>>[number];

/**
 * Income, spending and net for the month containing `date`. Entries carrying a
 * tag marked "leave out of monthly spending" are excluded unless asked for.
 */
export async function monthSummary(
  db: Db,
  ctx: HouseholdContext,
  date: string,
  opts: { includeExcluded?: boolean } = {},
) {
  const { start, end } = monthBounds(date);
  const excluded = db
    .select({ one: sql`1` })
    .from(transactionTag)
    .innerJoin(tag, eq(tag.id, transactionTag.tagId))
    .where(and(eq(transactionTag.transactionId, transaction.id), eq(tag.excludeFromSpending, true)));

  const rows = await db
    .select({
      type: transaction.type,
      total: sql<string>`coalesce(sum(${transaction.amountCents}), 0)`,
    })
    .from(transaction)
    .where(
      inHousehold(
        transaction,
        ctx,
        gte(transaction.date, start),
        lte(transaction.date, end),
        opts.includeExcluded ? undefined : notExists(excluded),
      ),
    )
    .groupBy(transaction.type);

  const income = Number(rows.find((r) => r.type === "income")?.total ?? 0);
  const expense = Number(rows.find((r) => r.type === "expense")?.total ?? 0);
  return { start, end, incomeCents: income, expenseCents: expense, netCents: income - expense };
}

/** Spending per category for a month, largest first. */
export async function spendingByCategory(db: Db, ctx: HouseholdContext, date: string) {
  const { start, end } = monthBounds(date);
  const rows = await db
    .select({
      categoryId: category.id,
      name: category.name,
      total: sql<string>`sum(${transaction.amountCents})`,
    })
    .from(transaction)
    .innerJoin(category, eq(category.id, transaction.categoryId))
    .where(inHousehold(transaction, ctx, eq(transaction.type, "expense"), gte(transaction.date, start), lte(transaction.date, end)))
    .groupBy(category.id, category.name)
    .orderBy(desc(sql`sum(${transaction.amountCents})`));
  return rows.map((r) => ({ ...r, totalCents: Number(r.total) }));
}

export async function tagsExist(db: Db, ctx: HouseholdContext, ids: string[]) {
  if (ids.length === 0) return true;
  const rows = await db.select({ id: tag.id }).from(tag).where(inHousehold(tag, ctx, inArray(tag.id, ids)));
  return rows.length === new Set(ids).size;
}

/** Money people are expected to pay back and haven't yet. */
export async function owedToYou(db: Db, ctx: HouseholdContext) {
  const [row] = await db
    .select({
      total: sql<string>`coalesce(sum(${reimbursement.amountCents}), 0)`.mapWith(Number),
      count: sql<string>`count(*)`.mapWith(Number),
    })
    .from(reimbursement)
    .where(inHousehold(reimbursement, ctx, eq(reimbursement.status, "expected")));
  return { totalCents: row?.total ?? 0, count: row?.count ?? 0 };
}
