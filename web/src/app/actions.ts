"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db/client";
import { auth } from "@/lib/auth";
import { type ActionResult, failure, validationFailure } from "@/lib/validation/action-result";
import { formDataToObject, householdInput, transactionInput } from "@/lib/validation/schemas";
import { seedStarterCatalog } from "@/server/catalog";
import { NotFoundError } from "@/server/scope";
import { requireHousehold, requireUser } from "@/server/session";
import { createTransaction, deleteTransaction } from "@/server/transactions";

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

export async function deleteTransactionAction(id: string): Promise<ActionResult> {
  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success) return failure("Unknown entry.");
  const ctx = await requireHousehold();
  try {
    await deleteTransaction(db, ctx, parsed.data);
  } catch (error) {
    if (error instanceof NotFoundError) return failure("That entry no longer exists.");
    throw error;
  }
  refresh();
  return { ok: true, data: undefined };
}
