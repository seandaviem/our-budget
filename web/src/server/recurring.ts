import { and, asc, desc, eq, lte } from "drizzle-orm";
import { category, paymentMethod, recurringRule, transaction } from "@/db/schema";
import type { Db } from "@/db/types";
import { isDue, nextOccurrence } from "@/lib/dates";
import type { RecurringRuleInput, RecurringRuleUpdate } from "@/lib/validation/schemas";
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
        amountVaries: input.amountVaries,
        createdBy: ctx.userId,
      })
      .returning({ id: recurringRule.id });
    return row;
  } catch (error) {
    if (isForeignKeyViolation(error)) throw new NotFoundError("Category or payment method");
    throw error;
  }
}

const ruleColumns = {
  id: recurringRule.id,
  title: recurringRule.title,
  type: recurringRule.type,
  amountCents: recurringRule.amountCents,
  categoryId: recurringRule.categoryId,
  categoryName: category.name,
  paymentMethodId: recurringRule.paymentMethodId,
  paymentMethodName: paymentMethod.name,
  cadence: recurringRule.cadence,
  interval: recurringRule.interval,
  nextDueDate: recurringRule.nextDueDate,
  endDate: recurringRule.endDate,
  amountVaries: recurringRule.amountVaries,
  active: recurringRule.active,
};

/** Every recurring item, active ones first by next date, then paused or ended ones. */
export async function listRecurringRules(db: Db, ctx: HouseholdContext) {
  return db
    .select(ruleColumns)
    .from(recurringRule)
    .innerJoin(category, eq(category.id, recurringRule.categoryId))
    .leftJoin(paymentMethod, eq(paymentMethod.id, recurringRule.paymentMethodId))
    .where(inHousehold(recurringRule, ctx))
    .orderBy(desc(recurringRule.active), asc(recurringRule.nextDueDate), asc(recurringRule.title));
}
export type RecurringRuleRow = Awaited<ReturnType<typeof listRecurringRules>>[number];

/** Rules whose next date has arrived: these drive the "ready to log" banner and review. */
export async function listDueRules(db: Db, ctx: HouseholdContext, today: string) {
  const rows = await db
    .select(ruleColumns)
    .from(recurringRule)
    .innerJoin(category, eq(category.id, recurringRule.categoryId))
    .leftJoin(paymentMethod, eq(paymentMethod.id, recurringRule.paymentMethodId))
    .where(inHousehold(recurringRule, ctx, eq(recurringRule.active, true), lte(recurringRule.nextDueDate, today)))
    .orderBy(asc(recurringRule.nextDueDate), asc(recurringRule.title));
  return rows.filter((r) => isDue(r.nextDueDate, today, r.endDate));
}

/** Changes a rule. Moving its next date re-anchors the day of month it repeats on. */
export async function updateRecurringRule(db: Db, ctx: HouseholdContext, input: RecurringRuleUpdate) {
  try {
    const rows = await db
      .update(recurringRule)
      .set({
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
        amountVaries: input.amountVaries,
        // A rule whose next date is past its end date has ended. Otherwise pausing stays as it was.
        ...(input.endDate !== null && input.startDate > input.endDate ? { active: false } : {}),
        updatedAt: new Date(),
      })
      .where(inHousehold(recurringRule, ctx, eq(recurringRule.id, input.id)))
      .returning({ id: recurringRule.id });
    if (rows.length === 0) throw new NotFoundError("Recurring item");
  } catch (error) {
    if (isForeignKeyViolation(error)) throw new NotFoundError("Category or payment method");
    throw error;
  }
}

/** Pauses or resumes a rule. A paused rule never comes due. */
export async function setRecurringActive(db: Db, ctx: HouseholdContext, id: string, active: boolean) {
  const rows = await db
    .update(recurringRule)
    .set({ active, updatedAt: new Date() })
    .where(inHousehold(recurringRule, ctx, eq(recurringRule.id, id)))
    .returning({ id: recurringRule.id });
  if (rows.length === 0) throw new NotFoundError("Recurring item");
}

/** Deletes a rule. Entries it already logged stay, no longer linked to it. */
export async function deleteRecurringRule(db: Db, ctx: HouseholdContext, id: string) {
  await db.transaction(async (tx) => {
    await tx
      .update(transaction)
      .set({ recurringRuleId: null })
      .where(inHousehold(transaction, ctx, eq(transaction.recurringRuleId, id)));
    const rows = await tx
      .delete(recurringRule)
      .where(inHousehold(recurringRule, ctx, eq(recurringRule.id, id)))
      .returning({ id: recurringRule.id });
    if (rows.length === 0) throw new NotFoundError("Recurring item");
  });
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
  overrides: { amountCents?: number; date?: string; dueDate?: string } = {},
) {
  return db.transaction(async (tx) => {
    const rule = await loadRule(tx as unknown as Db, ctx, ruleId);
    if (!rule.active) throw new NotFoundError("Active recurring item");
    // The screen showed a different occurrence (someone else already logged it).
    if (overrides.dueDate && overrides.dueDate !== rule.nextDueDate) throw new NotFoundError("Due occurrence");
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
export async function skipRecurring(db: Db, ctx: HouseholdContext, ruleId: string, dueDate?: string) {
  const rule = await loadRule(db, ctx, ruleId);
  if (dueDate && dueDate !== rule.nextDueDate) throw new NotFoundError("Due occurrence");
  const moved = await db
    .update(recurringRule)
    .set(advance(rule))
    .where(and(inHousehold(recurringRule, ctx, eq(recurringRule.id, rule.id)), eq(recurringRule.nextDueDate, rule.nextDueDate)))
    .returning({ id: recurringRule.id });
  if (moved.length === 0) throw new NotFoundError("Due occurrence");
}
