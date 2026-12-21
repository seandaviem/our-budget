import { and, asc, desc, eq, exists, gte, ilike, inArray, isNotNull, lte, notExists, or, type SQL, sql } from "drizzle-orm";
import { category, paymentMethod, person, recurringRule, reimbursement, tag, transaction, transactionTag } from "@/db/schema";
import type { Db } from "@/db/types";
import { monthBounds, nextOccurrence } from "@/lib/dates";
import type { EntryFilters } from "@/lib/filters";
import type { BulkEntry, TransactionInput, TransactionUpdate } from "@/lib/validation/schemas";
import { inHousehold, isForeignKeyViolation, NotFoundError, type HouseholdContext } from "./scope";

function translate(error: unknown): never {
  // A composite foreign key failed: the category, card or tag isn't in this household.
  if (isForeignKeyViolation(error)) throw new NotFoundError("Category, payment method or tag");
  throw error;
}

/** What `createTransaction` takes: an entry, optionally split across categories and with paybacks. */
export type NewEntry = Omit<TransactionInput, "splits" | "paybacks" | "repeat"> & Partial<Pick<TransactionInput, "splits" | "paybacks" | "repeat">>;

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Finds a person by name (case ignored) or adds them. */
async function personId(tx: Tx, ctx: HouseholdContext, name: string): Promise<string | null> {
  const trimmed = name.trim();
  if (!trimmed) return null;
  const [found] = await tx
    .select({ id: person.id })
    .from(person)
    .where(inHousehold(person, ctx, sql`lower(${person.name}) = lower(${trimmed})`))
    .limit(1);
  if (found) return found.id;
  const [created] = await tx.insert(person).values({ householdId: ctx.householdId, name: trimmed }).returning({ id: person.id });
  return created.id;
}

/**
 * Logs an entry. A split becomes one entry per part, sharing a split group; tags go on
 * every part and paybacks attach to the first. Returns the first entry's id.
 */
export async function createTransaction(db: Db, ctx: HouseholdContext, input: NewEntry) {
  const splits = input.splits ?? [];
  const paybacks = input.paybacks ?? [];
  const parts = splits.length > 1 ? splits : [{ categoryId: input.categoryId, amount: input.amount }];
  const splitGroupId = splits.length > 1 ? crypto.randomUUID() : null;
  try {
    return await db.transaction(async (tx) => {
      // "Repeats": set up the rule first so this entry counts as its first occurrence.
      let recurringRuleId: string | null = null;
      if (input.repeat && parts.length === 1) {
        const [rule] = await tx
          .insert(recurringRule)
          .values({
            householdId: ctx.householdId,
            title: input.title,
            type: input.type,
            amountCents: input.amount,
            categoryId: input.categoryId,
            paymentMethodId: input.paymentMethodId,
            cadence: input.repeat,
            interval: 1,
            anchorDay: Number(input.date.slice(8, 10)),
            nextDueDate: nextOccurrence(input.date, input.repeat, 1, Number(input.date.slice(8, 10))),
            createdBy: ctx.userId,
          })
          .returning({ id: recurringRule.id });
        recurringRuleId = rule.id;
      }
      const rows = await tx
        .insert(transaction)
        .values(
          parts.map((part) => ({
            householdId: ctx.householdId,
            type: input.type,
            date: input.date,
            title: input.title,
            notes: input.notes,
            amountCents: part.amount,
            categoryId: part.categoryId,
            paymentMethodId: input.paymentMethodId,
            createdBy: ctx.userId,
            splitGroupId,
            recurringRuleId,
          })),
        )
        .returning({ id: transaction.id });
      if (input.tagIds.length > 0) {
        await tx
          .insert(transactionTag)
          .values(rows.flatMap((row) => input.tagIds.map((tagId) => ({ householdId: ctx.householdId, transactionId: row.id, tagId }))));
      }
      for (const payback of paybacks) {
        await tx.insert(reimbursement).values({
          householdId: ctx.householdId,
          transactionId: rows[0].id,
          amountCents: payback.amount,
          date: input.date,
          personId: await personId(tx, ctx, payback.personName),
          status: payback.status,
        });
      }
      return rows[0];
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

/** The WHERE conditions for a set of Activity filters (the household is added by the caller). */
function filterConditions(f: EntryFilters): (SQL | undefined)[] {
  const words = f.q ? `%${f.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
  return [
    f.from ? gte(transaction.date, f.from) : undefined,
    f.to ? lte(transaction.date, f.to) : undefined,
    f.type ? eq(transaction.type, f.type) : undefined,
    f.categoryId ? eq(transaction.categoryId, f.categoryId) : undefined,
    f.paymentMethodId ? eq(transaction.paymentMethodId, f.paymentMethodId) : undefined,
    words ? or(ilike(transaction.title, words), ilike(transaction.notes, words)) : undefined,
    f.tagId
      ? exists(
          sql`(select 1 from ${transactionTag} where ${transactionTag.transactionId} = ${transaction.id} and ${transactionTag.tagId} = ${f.tagId})`,
        )
      : undefined,
    f.owed
      ? exists(
          sql`(select 1 from ${reimbursement} where ${reimbursement.transactionId} = ${transaction.id} and ${reimbursement.status} = 'expected')`,
        )
      : undefined,
  ];
}

export async function listTransactions(
  db: Db,
  ctx: HouseholdContext,
  opts: EntryFilters & { limit?: number; offset?: number; id?: string; ids?: string[] } = {},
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
      expectedCents: sql<string>`coalesce((select sum(${reimbursement.amountCents}) from ${reimbursement} where ${reimbursement.transactionId} = ${transaction.id} and ${reimbursement.status} = 'expected'), 0)`.mapWith(Number),
      paybacks: sql<PaybackRow[]>`coalesce((
        select json_agg(json_build_object('id', r.id, 'amountCents', r.amount_cents, 'status', r.status, 'personName', p.name) order by r.created_at)
        from ${reimbursement} r left join ${person} p on p.id = r.person_id
        where r.transaction_id = ${transaction.id}
      ), '[]'::json)`,
      splitGroupId: transaction.splitGroupId,
    })
    .from(transaction)
    .innerJoin(category, eq(category.id, transaction.categoryId))
    .leftJoin(paymentMethod, eq(paymentMethod.id, transaction.paymentMethodId))
    .where(
      inHousehold(
        transaction,
        ctx,
        ...filterConditions(opts),
        opts.id ? eq(transaction.id, opts.id) : undefined,
        opts.ids?.length ? inArray(transaction.id, opts.ids) : undefined,
      ),
    )
    .orderBy(desc(transaction.date), desc(transaction.createdAt))
    .limit(Math.min(opts.limit ?? 50, 50_000))
    .offset(opts.offset ?? 0);
}


/** Logs many plain entries at once (the bulk-entry grid), all or none. */
export async function createTransactions(db: Db, ctx: HouseholdContext, entries: BulkEntry[]) {
  try {
    const rows = await db
      .insert(transaction)
      .values(
        entries.map((e) => ({
          householdId: ctx.householdId,
          type: e.type,
          date: e.date,
          title: e.title,
          notes: e.notes,
          amountCents: e.amount,
          categoryId: e.categoryId,
          paymentMethodId: e.paymentMethodId,
          createdBy: ctx.userId,
        })),
      )
      .returning({ id: transaction.id });
    return { count: rows.length };
  } catch (error) {
    translate(error);
  }
}

/** How many entries match the filters, and what they add up to. */
export async function summarizeTransactions(db: Db, ctx: HouseholdContext, filters: EntryFilters) {
  const [row] = await db
    .select({
      count: sql<string>`count(*)`.mapWith(Number),
      spentCents: sql<string>`coalesce(sum(${transaction.amountCents}) filter (where ${transaction.type} = 'expense'), 0)`.mapWith(Number),
      incomeCents: sql<string>`coalesce(sum(${transaction.amountCents}) filter (where ${transaction.type} = 'income'), 0)`.mapWith(Number),
    })
    .from(transaction)
    .where(inHousehold(transaction, ctx, ...filterConditions(filters)));
  return row;
}

export type PaybackRow = { id: string; amountCents: number; status: "expected" | "received"; personName: string | null };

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

/** Marks an expected payback as received, or back to expected. */
export async function setPaybackStatus(db: Db, ctx: HouseholdContext, id: string, status: "expected" | "received") {
  const rows = await db
    .update(reimbursement)
    .set({ status })
    .where(inHousehold(reimbursement, ctx, eq(reimbursement.id, id)))
    .returning({ id: reimbursement.id });
  if (rows.length === 0) throw new NotFoundError("Payback");
}

export async function deletePayback(db: Db, ctx: HouseholdContext, id: string) {
  const rows = await db
    .delete(reimbursement)
    .where(inHousehold(reimbursement, ctx, eq(reimbursement.id, id)))
    .returning({ id: reimbursement.id });
  if (rows.length === 0) throw new NotFoundError("Payback");
}

/**
 * Past titles with what they usually go with, for autofill: the most recent category,
 * card, amount and type for each title, most used first.
 */
export async function titleSuggestions(db: Db, ctx: HouseholdContext, limit = 400) {
  const rows = await db.execute<{
    title: string;
    type: "income" | "expense";
    category_id: string;
    payment_method_id: string | null;
    amount_cents: number;
    uses: number;
  }>(sql`
    select distinct on (lower(t.title)) t.title, t.type, t.category_id, t.payment_method_id, t.amount_cents,
      count(*) over (partition by lower(t.title))::int as uses
    from ${transaction} t
    join ${category} c on c.id = t.category_id and c.archived_at is null
    where t.household_id = ${ctx.householdId} and t.split_group_id is null
    order by lower(t.title), t.date desc, t.created_at desc
  `);
  const list = (Array.isArray(rows) ? rows : (rows as { rows: typeof rows }).rows) as unknown as {
    title: string;
    type: "income" | "expense";
    category_id: string;
    payment_method_id: string | null;
    amount_cents: number;
    uses: number;
  }[];
  return list
    .sort((a, b) => b.uses - a.uses)
    .slice(0, limit)
    .map((r) => ({
      title: r.title,
      type: r.type,
      categoryId: r.category_id,
      paymentMethodId: r.payment_method_id,
      amountCents: Number(r.amount_cents),
      uses: Number(r.uses),
    }));
}

export type TitleSuggestion = Awaited<ReturnType<typeof titleSuggestions>>[number];

/** The card this person used last, to fill in on a new entry. */
export async function lastPaymentMethodId(db: Db, ctx: HouseholdContext): Promise<string | null> {
  const [row] = await db
    .select({ id: transaction.paymentMethodId })
    .from(transaction)
    .innerJoin(paymentMethod, eq(paymentMethod.id, transaction.paymentMethodId))
    .where(
      inHousehold(transaction, ctx, eq(transaction.createdBy, ctx.userId), isNotNull(transaction.paymentMethodId), sql`${paymentMethod.archivedAt} is null`),
    )
    .orderBy(desc(transaction.createdAt))
    .limit(1);
  return row?.id ?? null;
}

export async function listTags(db: Db, ctx: HouseholdContext) {
  return db
    .select({ id: tag.id, name: tag.name, excludeFromSpending: tag.excludeFromSpending })
    .from(tag)
    .where(inHousehold(tag, ctx))
    .orderBy(asc(tag.name));
}

/** Adds a tag, or returns the existing one with the same name (case ignored). */
export async function createTag(db: Db, ctx: HouseholdContext, name: string) {
  const [existing] = await db
    .select({ id: tag.id, name: tag.name, excludeFromSpending: tag.excludeFromSpending })
    .from(tag)
    .where(inHousehold(tag, ctx, sql`lower(${tag.name}) = lower(${name})`))
    .limit(1);
  if (existing) return existing;
  const [row] = await db
    .insert(tag)
    .values({ householdId: ctx.householdId, name })
    .returning({ id: tag.id, name: tag.name, excludeFromSpending: tag.excludeFromSpending });
  return row;
}

export async function listPeople(db: Db, ctx: HouseholdContext) {
  return db.select({ id: person.id, name: person.name }).from(person).where(inHousehold(person, ctx)).orderBy(asc(person.name));
}
