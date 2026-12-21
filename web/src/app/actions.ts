"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db/client";
import { auth } from "@/lib/auth";
import { serverEnv } from "@/lib/env";
import { createUndoToken, readUndoToken } from "@/lib/undo-token";
import { type ActionResult, failure, validationFailure } from "@/lib/validation/action-result";
import { parseAmountToCents } from "@/lib/money";
import {
  bulkEntries,
  formDataToObject,
  householdInput,
  recurringRuleInput,
  recurringRuleUpdate,
  tagName,
  transactionInput,
  transactionUpdate,
} from "@/lib/validation/schemas";
import {
  confirmRecurring,
  createRecurringRule,
  deleteRecurringRule,
  setRecurringActive,
  skipRecurring,
  updateRecurringRule,
} from "@/server/recurring";
import {
  type CatalogKind,
  createCategory,
  createPaymentMethod,
  mergeCatalogItems,
  renameCatalogItem,
  reorderCatalog,
  seedStarterCatalog,
  setCatalogArchived,
} from "@/server/catalog";
import { setTagExcluded, setTargets } from "@/server/insights";
import { isUniqueViolation, NotFoundError } from "@/server/scope";
import { requireHousehold, requireUser } from "@/server/session";
import {
  createTag,
  createTransaction,
  createTransactions,
  type DeletedTransaction,
  deletePayback,
  deleteTransaction,
  restoreTransaction,
  setPaybackStatus,
  updateTransaction,
} from "@/server/transactions";

/*
 * Every action follows the same three steps:
 *   1. validate input with Zod (never trust the browser),
 *   2. resolve the caller's household on the server (never from the form),
 *   3. call a data-access function that scopes every query to that household.
 */

export async function createHouseholdAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  await requireUser();
  const parsed = householdInput.safeParse(formDataToObject(formData));
  if (!parsed.success) return validationFailure(parsed.error);

  const requestHeaders = await headers();
  const created = await auth.api.createOrganization({
    body: { name: parsed.data.name, slug: `household-${crypto.randomUUID()}`, keepCurrentActiveOrganization: false },
    headers: requestHeaders,
  });
  if (!created) return failure("Couldn't create the household. Try again.");

  const ctx = await requireHousehold();
  await seedStarterCatalog(db, ctx);
  redirect("/dashboard");
}

export async function createTransactionAction(_prev: ActionResult<{ id: string }> | null, formData: FormData): Promise<ActionResult<{ id: string }>> {
  const parsed = transactionInput.safeParse(formDataToObject(formData, ["tagIds"]));
  if (!parsed.success) return validationFailure(parsed.error);
  const ctx = await requireHousehold();
  try {
    const row = await createTransaction(db, ctx, parsed.data);
    refresh();
    return { ok: true, data: row };
  } catch (error) {
    if (error instanceof NotFoundError) return failure("That category or payment method isn't available. Reload and try again.");
    throw error;
  }
}

export async function updateTransactionAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const parsed = transactionUpdate.safeParse(formDataToObject(formData, ["tagIds"]));
  if (!parsed.success) return validationFailure(parsed.error);
  const ctx = await requireHousehold();
  try {
    await updateTransaction(db, ctx, parsed.data);
  } catch (error) {
    if (error instanceof NotFoundError) return failure("That entry, category or payment method isn't available. Reload and try again.");
    throw error;
  }
  refresh();
  return { ok: true, data: undefined };
}

/** Deletes an entry and returns a signed, short-lived token that `restoreTransactionAction` accepts for Undo. */
export async function deleteTransactionAction(id: string): Promise<ActionResult<{ undoToken: string }>> {
  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success) return failure("Unknown entry.");
  const ctx = await requireHousehold();
  let deleted: DeletedTransaction;
  try {
    deleted = await deleteTransaction(db, ctx, parsed.data);
  } catch (error) {
    if (error instanceof NotFoundError) return failure("That entry no longer exists.");
    throw error;
  }
  refresh();
  return { ok: true, data: { undoToken: createUndoToken(deleted, ctx.householdId, serverEnv().BETTER_AUTH_SECRET) } };
}

export async function restoreTransactionAction(undoToken: string): Promise<ActionResult> {
  const parsed = z.string().max(200_000).safeParse(undoToken);
  if (!parsed.success) return failure("Couldn't undo that.");
  const ctx = await requireHousehold();
  const deleted = readUndoToken<DeletedTransaction>(parsed.data, ctx.householdId, serverEnv().BETTER_AUTH_SECRET);
  if (!deleted) return failure("Too late to undo that one.");
  try {
    await restoreTransaction(db, ctx, deleted);
  } catch (error) {
    // Already restored (duplicate id) or a category was archived meanwhile.
    if (error instanceof NotFoundError || isUniqueViolation(error)) return failure("Couldn't undo that.");
    throw error;
  }
  refresh();
  return { ok: true, data: undefined };
}

export async function setPaybackStatusAction(id: string, status: "expected" | "received"): Promise<ActionResult> {
  const parsed = z.object({ id: z.string().uuid(), status: z.enum(["expected", "received"]) }).safeParse({ id, status });
  if (!parsed.success) return failure("Unknown payback.");
  const ctx = await requireHousehold();
  try {
    await setPaybackStatus(db, ctx, parsed.data.id, parsed.data.status);
  } catch (error) {
    if (error instanceof NotFoundError) return failure("That payback no longer exists.");
    throw error;
  }
  refresh();
  return { ok: true, data: undefined };
}

export async function deletePaybackAction(id: string): Promise<ActionResult> {
  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success) return failure("Unknown payback.");
  const ctx = await requireHousehold();
  try {
    await deletePayback(db, ctx, parsed.data);
  } catch (error) {
    if (error instanceof NotFoundError) return failure("That payback no longer exists.");
    throw error;
  }
  refresh();
  return { ok: true, data: undefined };
}

export async function createTagAction(name: string): Promise<ActionResult<{ id: string; name: string }>> {
  const parsed = tagName.safeParse(name);
  if (!parsed.success) return failure(parsed.error.issues[0]?.message ?? "Enter a tag name.");
  const ctx = await requireHousehold();
  const row = await createTag(db, ctx, parsed.data);
  return { ok: true, data: { id: row.id, name: row.name } };
}

const GONE = "That item changed since you opened this page. Reload to see the latest.";

export async function createRecurringRuleAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const parsed = recurringRuleInput.safeParse(formDataToObject(formData));
  if (!parsed.success) return validationFailure(parsed.error);
  const ctx = await requireHousehold();
  try {
    await createRecurringRule(db, ctx, parsed.data);
  } catch (error) {
    if (error instanceof NotFoundError) return failure("That category or payment method isn't available. Reload and try again.");
    throw error;
  }
  refresh();
  return { ok: true, data: undefined };
}

export async function updateRecurringRuleAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const parsed = recurringRuleUpdate.safeParse(formDataToObject(formData));
  if (!parsed.success) return validationFailure(parsed.error);
  const ctx = await requireHousehold();
  try {
    await updateRecurringRule(db, ctx, parsed.data);
  } catch (error) {
    if (error instanceof NotFoundError) return failure(GONE);
    throw error;
  }
  refresh();
  return { ok: true, data: undefined };
}

const ruleId = z.string().uuid();
const dueDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export async function setRecurringActiveAction(id: string, active: boolean): Promise<ActionResult> {
  const parsed = z.object({ id: ruleId, active: z.boolean() }).safeParse({ id, active });
  if (!parsed.success) return failure("Unknown recurring item.");
  const ctx = await requireHousehold();
  try {
    await setRecurringActive(db, ctx, parsed.data.id, parsed.data.active);
  } catch (error) {
    if (error instanceof NotFoundError) return failure(GONE);
    throw error;
  }
  refresh();
  return { ok: true, data: undefined };
}

export async function deleteRecurringRuleAction(id: string): Promise<ActionResult> {
  const parsed = ruleId.safeParse(id);
  if (!parsed.success) return failure("Unknown recurring item.");
  const ctx = await requireHousehold();
  try {
    await deleteRecurringRule(db, ctx, parsed.data);
  } catch (error) {
    if (error instanceof NotFoundError) return failure(GONE);
    throw error;
  }
  refresh();
  return { ok: true, data: undefined };
}

const dueItem = z.object({ id: ruleId, dueDate, amount: z.string().max(20) });
type DueItem = z.infer<typeof dueItem>;

/** Logs due recurring items, each with the amount shown on the review screen. */
export async function logRecurringAction(items: DueItem[]): Promise<ActionResult<{ logged: number }>> {
  const parsed = z.array(dueItem).min(1).max(100).safeParse(items);
  if (!parsed.success) return failure("Nothing to log.");
  const withCents = parsed.data.map((item) => ({ ...item, cents: parseAmountToCents(item.amount) }));
  const bad = withCents.find((item) => !item.cents);
  if (bad) return failure("Enter an amount greater than zero for each item.");
  const ctx = await requireHousehold();
  let logged = 0;
  for (const item of withCents) {
    try {
      await confirmRecurring(db, ctx, item.id, { amountCents: item.cents!, dueDate: item.dueDate });
      logged += 1;
    } catch (error) {
      if (!(error instanceof NotFoundError)) throw error;
    }
  }
  refresh();
  if (logged === 0) return failure(GONE);
  return { ok: true, data: { logged } };
}

export async function skipRecurringAction(id: string, due: string): Promise<ActionResult> {
  const parsed = z.object({ id: ruleId, dueDate }).safeParse({ id, dueDate: due });
  if (!parsed.success) return failure("Unknown recurring item.");
  const ctx = await requireHousehold();
  try {
    await skipRecurring(db, ctx, parsed.data.id, parsed.data.dueDate);
  } catch (error) {
    if (error instanceof NotFoundError) return failure(GONE);
    throw error;
  }
  refresh();
  return { ok: true, data: undefined };
}

const targetLine = z.object({ categoryId: ruleId, amount: z.string().max(20) });

/** Saves monthly targets; an empty amount clears a category's target. */
export async function setTargetsAction(lines: z.infer<typeof targetLine>[]): Promise<ActionResult<{ saved: number }>> {
  const parsed = z.array(targetLine).min(1).max(200).safeParse(lines);
  if (!parsed.success) return failure("Nothing to save.");
  const targets: { categoryId: string; amountCents: number | null }[] = [];
  for (const line of parsed.data) {
    if (!line.amount.trim()) {
      targets.push({ categoryId: line.categoryId, amountCents: null });
      continue;
    }
    const cents = parseAmountToCents(line.amount);
    if (!cents) return failure("Enter each target as an amount greater than zero, or leave it blank.");
    targets.push({ categoryId: line.categoryId, amountCents: cents });
  }
  const ctx = await requireHousehold();
  try {
    await setTargets(db, ctx, targets);
  } catch (error) {
    if (error instanceof NotFoundError) return failure(GONE);
    throw error;
  }
  refresh();
  return { ok: true, data: { saved: targets.length } };
}

export async function setTagExcludedAction(id: string, excluded: boolean): Promise<ActionResult> {
  const parsed = z.object({ id: ruleId, excluded: z.boolean() }).safeParse({ id, excluded });
  if (!parsed.success) return failure("Unknown tag.");
  const ctx = await requireHousehold();
  try {
    await setTagExcluded(db, ctx, parsed.data.id, parsed.data.excluded);
  } catch (error) {
    if (error instanceof NotFoundError) return failure(GONE);
    throw error;
  }
  refresh();
  return { ok: true, data: undefined };
}

/* ---------- Categories and cards (Settings) ---------- */

const catalogKind = z.enum(["category", "card"]);
const catalogName = z.string().trim().min(1, "Enter a name").max(60, "Use 60 characters or fewer");
const catalogLabel = (kind: CatalogKind) => (kind === "category" ? "category" : "card");

export async function createCatalogItemAction(kind: CatalogKind, name: string): Promise<ActionResult<{ id: string }>> {
  const parsed = z.object({ kind: catalogKind, name: catalogName }).safeParse({ kind, name });
  if (!parsed.success) return failure(parsed.error.issues[0]?.message ?? "Enter a name.");
  const ctx = await requireHousehold();
  const input = { name: parsed.data.name, icon: parsed.data.kind === "category" ? "receipt" : "credit-card", parentId: null };
  const row = parsed.data.kind === "category" ? await createCategory(db, ctx, input) : await createPaymentMethod(db, ctx, input);
  refresh();
  return { ok: true, data: { id: row.id } };
}

export async function renameCatalogItemAction(kind: CatalogKind, id: string, name: string): Promise<ActionResult> {
  const parsed = z.object({ kind: catalogKind, id: ruleId, name: catalogName }).safeParse({ kind, id, name });
  if (!parsed.success) return failure(parsed.error.issues[0]?.message ?? "Enter a name.");
  const ctx = await requireHousehold();
  try {
    await renameCatalogItem(db, ctx, parsed.data.kind, parsed.data.id, parsed.data.name);
  } catch (error) {
    if (error instanceof NotFoundError) return failure(GONE);
    throw error;
  }
  refresh();
  return { ok: true, data: undefined };
}

export async function setCatalogArchivedAction(kind: CatalogKind, id: string, archived: boolean): Promise<ActionResult> {
  const parsed = z.object({ kind: catalogKind, id: ruleId, archived: z.boolean() }).safeParse({ kind, id, archived });
  if (!parsed.success) return failure("Unknown item.");
  const ctx = await requireHousehold();
  try {
    await setCatalogArchived(db, ctx, parsed.data.kind, parsed.data.id, parsed.data.archived);
  } catch (error) {
    if (error instanceof NotFoundError) return failure(GONE);
    throw error;
  }
  refresh();
  return { ok: true, data: undefined };
}

export async function reorderCatalogAction(kind: CatalogKind, ids: string[]): Promise<ActionResult> {
  const parsed = z.object({ kind: catalogKind, ids: z.array(ruleId).max(500) }).safeParse({ kind, ids });
  if (!parsed.success) return failure("Couldn't save that order.");
  const ctx = await requireHousehold();
  await reorderCatalog(db, ctx, parsed.data.kind, parsed.data.ids);
  refresh();
  return { ok: true, data: undefined };
}

export async function mergeCatalogItemsAction(kind: CatalogKind, fromId: string, intoId: string): Promise<ActionResult<{ moved: number }>> {
  const parsed = z
    .object({ kind: catalogKind, fromId: ruleId, intoId: ruleId })
    .refine((v) => v.fromId !== v.intoId, "Pick a different one to merge into")
    .safeParse({ kind, fromId, intoId });
  if (!parsed.success) return failure(parsed.error.issues[0]?.message ?? `Pick a ${catalogLabel(kind)} to merge into.`);
  const ctx = await requireHousehold();
  try {
    const result = await mergeCatalogItems(db, ctx, parsed.data.kind, parsed.data.fromId, parsed.data.intoId);
    refresh();
    return { ok: true, data: result };
  } catch (error) {
    if (error instanceof NotFoundError) return failure(GONE);
    throw error;
  }
}

/**
 * Saves the bulk-entry grid. Either every row saves or none do; errors come back
 * keyed by row, like "3.amount".
 */
export async function createTransactionsAction(rows: unknown[]): Promise<ActionResult<{ count: number }>> {
  const parsed = bulkEntries.safeParse(rows);
  if (!parsed.success) return validationFailure(parsed.error);
  const ctx = await requireHousehold();
  try {
    const result = await createTransactions(db, ctx, parsed.data);
    refresh();
    return { ok: true, data: result };
  } catch (error) {
    if (error instanceof NotFoundError) return failure("A category or card isn't available any more. Reload and try again.");
    throw error;
  }
}
