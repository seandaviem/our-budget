import { z } from "zod";
import { isIsoDate } from "@/lib/dates";
import { parseAmountToCents } from "@/lib/money";

/** A "YYYY-MM-DD" calendar date that actually exists. */
export const isoDate = z.string().trim().refine(isIsoDate, "Enter a valid date");

/** A typed amount ("12.34", "$1,200") parsed to positive integer cents. */
export const amountCents = z.union([z.string(), z.number()]).transform((value, ctx) => {
  const cents = typeof value === "number" ? (Number.isSafeInteger(value) && value > 0 ? value : null) : parseAmountToCents(value);
  if (cents === null) {
    ctx.addIssue({ code: "custom", message: "Enter an amount greater than zero, with at most two decimals" });
    return z.NEVER;
  }
  return cents;
});

export const id = z.string().uuid("Pick an option");

/** Optional select: an empty string from a form becomes null. */
export const optionalId = z
  .union([z.literal(""), z.null(), z.undefined(), id])
  .transform((v) => (v ? v : null));

export const name = (label: string, max = 60) =>
  z.string().trim().min(1, `${label} is required`).max(max, `${label} must be ${max} characters or fewer`);

export const transactionType = z.enum(["income", "expense"]);
export const cadence = z.enum(["weekly", "monthly", "yearly"]);
