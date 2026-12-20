import { and, asc, eq, lte } from "drizzle-orm";
import { recurringRule, transaction } from "@/db/schema";
import type { Db } from "@/db/types";
import { isDue, nextOccurrence } from "@/lib/dates";
import type { RecurringRuleInput } from "@/lib/validation/schemas";
import { inHousehold, isForeignKeyViolation, NotFoundError, type HouseholdContext } from "./scope";

export async function createRecurringRule(db: Db, ctx: HouseholdContext, input: RecurringRuleInput) {
  try {
    const [row] = await db
      .insert(recurringRule)
      .values({
        householdId: ctx.householdId,
        title: input.title,
        type: input.type,
        amountCents: input.amount,
        categoryId: input.categoryId,
        paymentMethodId: input.paymentMethodId,
        cadence: input.cadence,
        interval: input.interval,
        anchorDay: Number(input.startDate.slice(8, 10)),
        nextDueDate: input.startDate,
        endDate: input.endDate,
        createdBy: ctx.userId,
      })
      .returning({ id: recurringRule.id });
    return row;
  } catch (error) {
    if (isForeignKeyViolation(error)) throw new NotFoundError("Category or payment method");
    throw error;
  }
}

/** Rules whose next date has arrived: these drive the "payments are ready" banner. */
export async function listDueRules(db: Db, ctx: HouseholdContext, today: string) {
  const rows = await db
    .select()
    .from(recurringRule)
    .where(inHousehold(recurringRule, ctx, eq(recurringRule.active, true), lte(recurringRule.nextDueDate, today)))
    .orderBy(asc(recurringRule.nextDueDate));
  return rows.filter((r) => isDue(r.nextDueDate, today, r.endDate));
}

async function loadRule(db: Db, ctx: HouseholdContext, ruleId: string) {
  const [rule] = await db
    .select()
    .from(recurringRule)
    .where(inHousehold(recurringRule, ctx, eq(recurringRule.id, ruleId)))
    .limit(1);
  if (!rule) throw new NotFoundError("Recurring item");
  return rule;
}

function advance(rule: typeof recurringRule.$inferSelect) {
  const next = nextOccurrence(rule.nextDueDate, rule.cadence, rule.interval, rule.anchorDay);
  const ended = rule.endDate !== null && next > rule.endDate;
  return { nextDueDate: next, active: !ended };
}

/**
 * Logs the due occurrence as a transaction (optionally with a changed amount)
 * and moves the rule forward one cadence, atomically. The update is guarded on
 * the date it read, so two people confirming at once can't log it twice.
 */
export async function confirmRecurring(
  db: Db,
  ctx: HouseholdContext,
  ruleId: string,
  overrides: { amountCents?: number; date?: string } = {},
) {
  return db.transaction(async (tx) => {
    const rule = await loadRule(tx as unknown as Db, ctx, ruleId);
    if (!rule.active) throw new NotFoundError("Active recurring item");
    const moved = await tx
      .update(recurringRule)
      .set(advance(rule))
      .where(and(inHousehold(recurringRule, ctx, eq(recurringRule.id, rule.id)), eq(recurringRule.nextDueDate, rule.nextDueDate)))
      .returning({ id: recurringRule.id });
    if (moved.length === 0) throw new NotFoundError("Due occurrence");
    const [row] = await tx
      .insert(transaction)
      .values({
        householdId: ctx.householdId,
        type: rule.type,
        date: overrides.date ?? rule.nextDueDate,
        title: rule.title,
        amountCents: overrides.amountCents ?? rule.amountCents,
        categoryId: rule.categoryId,
        paymentMethodId: rule.paymentMethodId,
        createdBy: ctx.userId,
        recurringRuleId: rule.id,
      })
      .returning({ id: transaction.id });
    return row;
  });
}

/** Skips the due occurrence without logging anything. */
export async function skipRecurring(db: Db, ctx: HouseholdContext, ruleId: string) {
  const rule = await loadRule(db, ctx, ruleId);
  const moved = await db
    .update(recurringRule)
    .set(advance(rule))
    .where(and(inHousehold(recurringRule, ctx, eq(recurringRule.id, rule.id)), eq(recurringRule.nextDueDate, rule.nextDueDate)))
    .returning({ id: recurringRule.id });
  if (moved.length === 0) throw new NotFoundError("Due occurrence");
}
