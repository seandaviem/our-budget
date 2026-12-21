import { z } from "zod";
import { amountCents, cadence, id, isoDate, name, optionalId, transactionType } from "./common";

/** A form field carrying JSON (the add form sends split lines and paybacks this way). */
const jsonList = <T extends z.ZodType>(item: T, max: number) =>
  z
    .union([z.string(), z.undefined()])
    .transform((raw, ctx) => {
      if (!raw) return [];
      try {
        return JSON.parse(raw) as unknown;
      } catch {
        ctx.addIssue({ code: "custom", message: "Couldn't read that list" });
        return z.NEVER;
      }
    })
    .pipe(z.array(item).max(max));

export const splitLine = z.object({ categoryId: id, amount: amountCents });
export const paybackLine = z.object({
  amount: amountCents,
  personName: z.string().trim().max(60).default(""),
  status: z.enum(["expected", "received"]).default("expected"),
});

const transactionFields = z.object({
  type: transactionType,
  date: isoDate,
  title: name("Title", 120),
  notes: z.string().trim().max(2000, "Notes must be 2,000 characters or fewer").default(""),
  amount: amountCents,
  categoryId: id,
  paymentMethodId: optionalId,
  tagIds: z.array(id).max(20).default([]),
});

export const transactionInput = transactionFields
  .extend({
    /** Two or more parts that add up to the amount; each becomes its own entry. */
    splits: jsonList(splitLine, 12).default([]),
    /** Money someone will pay (or has paid) back for this purchase. */
    paybacks: jsonList(paybackLine, 12).default([]),
    /** Also set this up as a recurring entry, next due one cadence after this date. */
    repeat: z.union([z.literal(""), cadence]).optional().transform((v) => (v ? v : null)),
  })
  .superRefine((t, ctx) => {
    if (t.splits.length === 1) ctx.addIssue({ code: "custom", path: ["splits"], message: "A split needs at least two parts" });
    if (t.splits.length > 1 && t.splits.reduce((sum, s) => sum + s.amount, 0) !== t.amount) {
      ctx.addIssue({ code: "custom", path: ["splits"], message: "The parts must add up to the amount" });
    }
    if (t.repeat && t.splits.length > 1) ctx.addIssue({ code: "custom", path: ["repeat"], message: "A split entry can't repeat yet" });
    if (t.paybacks.length > 0 && t.type !== "expense") {
      ctx.addIssue({ code: "custom", path: ["paybacks"], message: "Paybacks only go on expenses" });
    }
    if (t.paybacks.reduce((sum, p) => sum + p.amount, 0) > t.amount) {
      ctx.addIssue({ code: "custom", path: ["paybacks"], message: "Paybacks can't be more than the amount" });
    }
  });
export type TransactionInput = z.infer<typeof transactionInput>;

export const transactionUpdate = transactionFields.extend({ id });

/** Rows from the bulk-entry grid: plain entries, no splits or paybacks. */
export const bulkEntries = z.array(transactionFields.omit({ tagIds: true })).min(1, "Add at least one entry").max(200, "Save 200 or fewer at a time");
export type BulkEntry = z.infer<typeof bulkEntries>[number];
export type TransactionUpdate = z.infer<typeof transactionUpdate>;

export const tagName = name("Tag", 40);

export const categoryInput = z.object({
  name: name("Name"),
  icon: z.string().trim().max(40).default("receipt"),
  parentId: optionalId,
});
export type CategoryInput = z.infer<typeof categoryInput>;

export const paymentMethodInput = z.object({
  name: name("Name"),
  icon: z.string().trim().max(40).default("credit-card"),
});
export type PaymentMethodInput = z.infer<typeof paymentMethodInput>;

export const householdInput = z.object({
  name: name("Household name"),
});
export type HouseholdInput = z.infer<typeof householdInput>;

/** A checkbox: "on" (or "true") when ticked, missing when not. */
const checkbox = z
  .union([z.literal("on"), z.literal("true"), z.literal("false"), z.boolean(), z.undefined()])
  .transform((v) => v === true || v === "on" || v === "true");

const recurringRuleFields = z.object({
  title: name("Title", 120),
  type: transactionType,
  amount: amountCents,
  categoryId: id,
  paymentMethodId: optionalId,
  cadence,
  interval: z.coerce.number().int().min(1, "Enter 1 or more").max(99, "Enter 99 or less").default(1),
  /** The first date it comes due (for an existing rule: the next one). */
  startDate: isoDate,
  endDate: z.union([z.literal(""), z.null(), isoDate]).optional().transform((v) => (v ? v : null)),
  amountVaries: checkbox.default(false),
});
const endAfterStart = { message: "End date must be on or after the next date", path: ["endDate"] };

export const recurringRuleInput = recurringRuleFields.refine((r) => !r.endDate || r.endDate >= r.startDate, endAfterStart);
export const recurringRuleUpdate = recurringRuleFields.extend({ id }).refine((r) => !r.endDate || r.endDate >= r.startDate, endAfterStart);
export type RecurringRuleUpdate = z.infer<typeof recurringRuleUpdate>;

export type RecurringRuleInput = z.infer<typeof recurringRuleInput>;

export const reimbursementInput = z.object({
  transactionId: id,
  amount: amountCents,
  date: isoDate,
  paymentMethodId: optionalId,
  personId: optionalId,
  status: z.enum(["expected", "received"]).default("received"),
  notes: z.string().trim().max(2000).default(""),
});
export type ReimbursementInput = z.infer<typeof reimbursementInput>;

/** Reads a FormData into a plain object, collecting repeated keys (like tagIds) into arrays. */
export function formDataToObject(formData: FormData, arrayKeys: readonly string[] = []): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of new Set(formData.keys())) {
    if (key.startsWith("$ACTION")) continue;
    const values = formData.getAll(key).filter((v): v is string => typeof v === "string");
    out[key] = arrayKeys.includes(key) ? values : values[0];
  }
  for (const key of arrayKeys) out[key] ??= [];
  return out;
}
