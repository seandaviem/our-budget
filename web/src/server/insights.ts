import { and, asc, desc, eq, gte, lte, min, notExists, type SQL, sql } from "drizzle-orm";
import { budgetTarget, category, paymentMethod, person, reimbursement, tag, transaction, transactionTag } from "@/db/schema";
import type { Db } from "@/db/types";
import { addMonths } from "@/lib/dates";
import { averageWindow, monthsIn } from "@/lib/periods";
import { inHousehold, isForeignKeyViolation, NotFoundError, type HouseholdContext } from "./scope";

/** Entries carrying a tag marked "leave out of spending" (big purchases). */
function excludedEntry(db: Db) {
  return db
    .select({ one: sql`1` })
    .from(transactionTag)
    .innerJoin(tag, eq(tag.id, transactionTag.tagId))
    .where(and(eq(transactionTag.transactionId, transaction.id), eq(tag.excludeFromSpending, true)));
}

const isExcluded = sql<boolean>`exists (
  select 1 from ${transactionTag} tt join ${tag} tg on tg.id = tt.tag_id
  where tt.transaction_id = "transaction"."id" and tg.exclude_from_spending
)`;

/** Narrowing shared by the dashboard's figures: one card, and (for a category page) one category. */
export type Scope = { paymentMethodId?: string | null; categoryId?: string | null };

function scoped(s: Scope): (SQL | undefined)[] {
  return [
    s.paymentMethodId ? eq(transaction.paymentMethodId, s.paymentMethodId) : undefined,
    s.categoryId ? eq(transaction.categoryId, s.categoryId) : undefined,
  ];
}

/** The household's earliest entry date, where an all-time view starts. */
export async function firstEntryDate(db: Db, ctx: HouseholdContext): Promise<string | null> {
  const [row] = await db.select({ first: min(transaction.date) }).from(transaction).where(inHousehold(transaction, ctx));
  return row?.first ?? null;
}

/**
 * Income, spending and net between two dates. Big purchases are left out of
 * spending unless asked, and their total is returned separately either way.
 */
export async function periodSummary(db: Db, ctx: HouseholdContext, from: string, to: string, opts: { includeExcluded?: boolean } & Scope = {}) {
  const rows = await db
    .select({
      type: transaction.type,
      excluded: isExcluded,
      total: sql<string>`coalesce(sum(${transaction.amountCents}), 0)`,
    })
    .from(transaction)
    .where(inHousehold(transaction, ctx, gte(transaction.date, from), lte(transaction.date, to), ...scoped(opts)))
    .groupBy(transaction.type, isExcluded);
  const sum = (type: "income" | "expense", excluded?: boolean) =>
    rows.filter((r) => r.type === type && (excluded === undefined || r.excluded === excluded)).reduce((s, r) => s + Number(r.total), 0);
  const bigCents = sum("expense", true);
  const income = opts.includeExcluded ? sum("income") : sum("income", false);
  const expense = opts.includeExcluded ? sum("expense") : sum("expense", false);
  return { incomeCents: income, expenseCents: expense, netCents: income - expense, bigPurchaseCents: bigCents };
}
export type PeriodSummary = Awaited<ReturnType<typeof periodSummary>>;

/** Income and spending per month (or per year) between two dates, with empty buckets filled in. */
export async function cashFlow(
  db: Db,
  ctx: HouseholdContext,
  from: string,
  to: string,
  opts: { grain: "month" | "year"; includeExcluded?: boolean } & Scope,
) {
  const bucket = opts.grain === "month" ? sql<string>`to_char(${transaction.date}, 'YYYY-MM')` : sql<string>`to_char(${transaction.date}, 'YYYY')`;
  const rows = await db
    .select({ bucket, type: transaction.type, total: sql<string>`sum(${transaction.amountCents})` })
    .from(transaction)
    .where(
      inHousehold(
        transaction,
        ctx,
        gte(transaction.date, from),
        lte(transaction.date, to),
        opts.includeExcluded ? undefined : notExists(excludedEntry(db)),
        ...scoped(opts),
      ),
    )
    .groupBy(bucket, transaction.type);
  const keys =
    opts.grain === "month"
      ? monthsIn(from, to).map((m) => m.slice(0, 7))
      : Array.from({ length: Number(to.slice(0, 4)) - Number(from.slice(0, 4)) + 1 }, (_, i) => String(Number(from.slice(0, 4)) + i));
  return keys.map((key) => {
    const pick = (type: "income" | "expense") => Number(rows.find((r) => r.bucket === key && r.type === type)?.total ?? 0);
    return { key, incomeCents: pick("income"), expenseCents: pick("expense") };
  });
}
export type CashFlowPoint = Awaited<ReturnType<typeof cashFlow>>[number];

/**
 * Spending per category for the period, beside its monthly target, its average
 * over the 12 full months before `anchorMonth`, and its last 6 months for a sparkline.
 */
export async function categoryBreakdown(
  db: Db,
  ctx: HouseholdContext,
  opts: { from: string; to: string; anchorMonth: string; includeExcluded?: boolean; paymentMethodId?: string | null },
) {
  const card = opts.paymentMethodId ? eq(transaction.paymentMethodId, opts.paymentMethodId) : undefined;
  const avg = averageWindow(opts.anchorMonth);
  const sparkFrom = addMonths(opts.anchorMonth, -5);
  const historyFrom = [avg.from, sparkFrom, opts.from].sort()[0];
  const historyTo = [avg.to, addMonths(opts.anchorMonth, 1), opts.to].sort().at(-1)!;
  const exclude = opts.includeExcluded ? undefined : notExists(excludedEntry(db));
  const month = sql<string>`to_char(${transaction.date}, 'YYYY-MM-01')`;

  const [monthly, inPeriod, targets, categories, first] = await Promise.all([
    db
      .select({ categoryId: transaction.categoryId, month, total: sql<string>`sum(${transaction.amountCents})` })
      .from(transaction)
      .where(inHousehold(transaction, ctx, eq(transaction.type, "expense"), gte(transaction.date, historyFrom), lte(transaction.date, historyTo), exclude, card))
      .groupBy(transaction.categoryId, month),
    db
      .select({ categoryId: transaction.categoryId, total: sql<string>`sum(${transaction.amountCents})` })
      .from(transaction)
      .where(inHousehold(transaction, ctx, eq(transaction.type, "expense"), gte(transaction.date, opts.from), lte(transaction.date, opts.to), exclude, card))
      .groupBy(transaction.categoryId),
    db.select({ categoryId: budgetTarget.categoryId, amountCents: budgetTarget.amountCents }).from(budgetTarget).where(inHousehold(budgetTarget, ctx)),
    db
      .select({ id: category.id, name: category.name, archivedAt: category.archivedAt })
      .from(category)
      .where(inHousehold(category, ctx))
      .orderBy(asc(category.sortOrder), asc(category.name)),
    firstEntryDate(db, ctx),
  ]);

  // A newer household averages over the months it has, not twelve.
  const historyMonths = first && first > avg.from ? Math.max(1, monthsIn(first, avg.to).length) : 12;
  const sparkMonths = monthsIn(sparkFrom, opts.anchorMonth);

  return categories
    .map((c) => {
      const spentCents = Number(inPeriod.find((r) => r.categoryId === c.id)?.total ?? 0);
      const forMonth = (m: string) => Number(monthly.find((r) => r.categoryId === c.id && r.month === m)?.total ?? 0);
      const avgTotal = monthly
        .filter((r) => r.categoryId === c.id && r.month >= avg.from && r.month <= avg.to)
        .reduce((s, r) => s + Number(r.total), 0);
      return {
        categoryId: c.id,
        name: c.name,
        archived: c.archivedAt !== null,
        spentCents,
        targetCents: targets.find((t) => t.categoryId === c.id)?.amountCents ?? null,
        averageCents: first && first <= avg.to ? Math.round(avgTotal / historyMonths) : null,
        thisMonthCents: forMonth(opts.anchorMonth),
        sparkline: sparkMonths.map(forMonth),
      };
    })
    .filter((r) => !r.archived || r.spentCents > 0 || r.targetCents !== null)
    .filter((r) => r.spentCents > 0 || r.targetCents !== null || (r.averageCents ?? 0) > 0)
    .sort((a, b) => b.spentCents - a.spentCents || a.name.localeCompare(b.name));
}
export type CategoryRow = Awaited<ReturnType<typeof categoryBreakdown>>[number];

/* ---------- Digging in: top items, biggest purchases, cards ---------- */

type SpendingFilter = { from: string; to: string; includeExcluded?: boolean; type?: "expense" | "income" } & Scope;

function spending(db: Db, f: SpendingFilter): (SQL | undefined)[] {
  return [
    eq(transaction.type, f.type ?? "expense"),
    gte(transaction.date, f.from),
    lte(transaction.date, f.to),
    f.includeExcluded ? undefined : notExists(excludedEntry(db)),
    ...scoped(f),
  ];
}

/**
 * Spending grouped by what it was (the title, case and spacing ignored), biggest
 * total first: "Sushi Ko, 6 times, $255". Shows the most recent spelling.
 */
export async function topItems(db: Db, ctx: HouseholdContext, f: SpendingFilter, limit = 8) {
  const key = sql<string>`lower(regexp_replace(trim(${transaction.title}), '\\s+', ' ', 'g'))`;
  const rows = await db
    .select({
      key,
      title: sql<string>`(array_agg(${transaction.title} order by ${transaction.date} desc, ${transaction.createdAt} desc))[1]`,
      count: sql<string>`count(*)`.mapWith(Number),
      totalCents: sql<string>`sum(${transaction.amountCents})`.mapWith(Number),
      lastDate: sql<string>`max(${transaction.date})`,
      categoryId: sql<string>`(array_agg(${transaction.categoryId}::text order by ${transaction.date} desc))[1]`,
      categoryCount: sql<string>`count(distinct ${transaction.categoryId})`.mapWith(Number),
    })
    .from(transaction)
    .where(inHousehold(transaction, ctx, ...spending(db, f)))
    .groupBy(key)
    .orderBy(desc(sql`sum(${transaction.amountCents})`), asc(key))
    .limit(limit);
  return rows;
}
export type TopItem = Awaited<ReturnType<typeof topItems>>[number];

/** The ids of the largest single purchases, biggest first. */
export async function biggestPurchaseIds(db: Db, ctx: HouseholdContext, f: SpendingFilter, limit = 5) {
  const rows = await db
    .select({ id: transaction.id })
    .from(transaction)
    .where(inHousehold(transaction, ctx, ...spending(db, f)))
    .orderBy(desc(transaction.amountCents), desc(transaction.date))
    .limit(limit);
  return rows.map((r) => r.id);
}

/** Spending per card (entries with no card grouped as "No card"), biggest first. */
export async function spendingByCard(db: Db, ctx: HouseholdContext, f: SpendingFilter) {
  const rows = await db
    .select({
      paymentMethodId: transaction.paymentMethodId,
      name: paymentMethod.name,
      count: sql<string>`count(*)`.mapWith(Number),
      totalCents: sql<string>`sum(${transaction.amountCents})`.mapWith(Number),
    })
    .from(transaction)
    .leftJoin(paymentMethod, eq(paymentMethod.id, transaction.paymentMethodId))
    .where(inHousehold(transaction, ctx, ...spending(db, f)))
    .groupBy(transaction.paymentMethodId, paymentMethod.name)
    .orderBy(desc(sql`sum(${transaction.amountCents})`));
  return rows.map((r) => ({ ...r, name: r.name ?? "No card" }));
}

/** A category's name, monthly target and whether it's archived; null if it isn't this household's. */
export async function categoryInfo(db: Db, ctx: HouseholdContext, id: string) {
  const [row] = await db
    .select({ id: category.id, name: category.name, archivedAt: category.archivedAt, targetCents: budgetTarget.amountCents })
    .from(category)
    .leftJoin(budgetTarget, and(eq(budgetTarget.categoryId, category.id), eq(budgetTarget.householdId, category.householdId)))
    .where(inHousehold(category, ctx, eq(category.id, id)));
  return row ?? null;
}

/** Sets (or, with null, clears) monthly targets for several categories at once. */
export async function setTargets(db: Db, ctx: HouseholdContext, targets: { categoryId: string; amountCents: number | null }[]) {
  try {
    await db.transaction(async (tx) => {
      for (const t of targets) {
        if (t.amountCents === null) {
          await tx.delete(budgetTarget).where(inHousehold(budgetTarget, ctx, eq(budgetTarget.categoryId, t.categoryId)));
        } else {
          await tx
            .insert(budgetTarget)
            .values({ householdId: ctx.householdId, categoryId: t.categoryId, amountCents: t.amountCents })
            .onConflictDoUpdate({
              target: [budgetTarget.householdId, budgetTarget.categoryId],
              set: { amountCents: t.amountCents, updatedAt: new Date() },
            });
        }
      }
    });
  } catch (error) {
    if (isForeignKeyViolation(error)) throw new NotFoundError("Category");
    throw error;
  }
}

/** Paybacks still expected, newest purchase first, with who owes them and for what. */
export async function listOwed(db: Db, ctx: HouseholdContext) {
  return db
    .select({
      id: reimbursement.id,
      amountCents: reimbursement.amountCents,
      personName: person.name,
      title: transaction.title,
      date: transaction.date,
      transactionId: transaction.id,
    })
    .from(reimbursement)
    .innerJoin(transaction, eq(transaction.id, reimbursement.transactionId))
    .leftJoin(person, eq(person.id, reimbursement.personId))
    .where(inHousehold(reimbursement, ctx, eq(reimbursement.status, "expected")))
    .orderBy(sql`${transaction.date} desc`, asc(reimbursement.createdAt));
}
export type OwedRow = Awaited<ReturnType<typeof listOwed>>[number];

/** Marks a tag as left out of spending (like "Big purchase"), or counts it again. */
export async function setTagExcluded(db: Db, ctx: HouseholdContext, id: string, excluded: boolean) {
  const rows = await db
    .update(tag)
    .set({ excludeFromSpending: excluded, updatedAt: new Date() })
    .where(inHousehold(tag, ctx, eq(tag.id, id)))
    .returning({ id: tag.id });
  if (rows.length === 0) throw new NotFoundError("Tag");
}

