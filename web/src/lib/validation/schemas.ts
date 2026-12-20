import { z } from "zod";
import { amountCents, cadence, id, isoDate, name, optionalId, transactionType } from "./common";

export const transactionInput = z.object({
  type: transactionType,
  date: isoDate,
  title: name("Title", 120),
  notes: z.string().trim().max(2000, "Notes must be 2,000 characters or fewer").default(""),
  amount: amountCents,
  categoryId: id,
  paymentMethodId: optionalId,
  tagIds: z.array(id).max(20).default([]),
});
export type TransactionInput = z.infer<typeof transactionInput>;

export const transactionUpdate = transactionInput.extend({ id });
export type TransactionUpdate = z.infer<typeof transactionUpdate>;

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

export const recurringRuleInput = z
  .object({
    title: name("Title", 120),
    type: transactionType,
    amount: amountCents,
    categoryId: id,
    paymentMethodId: optionalId,
    cadence,
    interval: z.coerce.number().int().min(1).max(99).default(1),
    startDate: isoDate,
    endDate: z.union([z.literal(""), z.null(), z.undefined(), isoDate]).transform((v) => (v ? v : null)),
  })
  .refine((r) => !r.endDate || r.endDate >= r.startDate, {
    message: "End date must be on or after the start date",
    path: ["endDate"],
  });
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
