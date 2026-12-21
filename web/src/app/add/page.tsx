import { X } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import type { Prefill } from "@/components/entries/entry-form";
import { db } from "@/db/client";
import { todayIn } from "@/lib/dates";
import { listCategories, listPaymentMethods } from "@/server/catalog";
import { requireHousehold } from "@/server/session";
import { lastPaymentMethodId, listPeople, listTags, listTransactions, titleSuggestions } from "@/server/transactions";
import { AddEntryForm } from "./add-entry-form";

export const metadata: Metadata = { title: "New entry" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Form({ searchParams }: { searchParams: Promise<{ from?: string | string[] }> }) {
  const ctx = await requireHousehold();
  const { from } = await searchParams;
  const fromId = typeof from === "string" && UUID.test(from) ? from : null;
  const [categories, paymentMethods, tags, people, suggestions, lastCard, source] = await Promise.all([
    listCategories(db, ctx),
    listPaymentMethods(db, ctx),
    listTags(db, ctx),
    listPeople(db, ctx),
    titleSuggestions(db, ctx),
    lastPaymentMethodId(db, ctx),
    fromId ? listTransactions(db, ctx, { id: fromId, limit: 1 }) : Promise.resolve([]),
  ]);
  const original = source[0];
  const prefill: Prefill | undefined = original
    ? {
        type: original.type,
        title: original.title,
        amountCents: original.amountCents,
        categoryId: original.categoryId,
        paymentMethodId: original.paymentMethodId,
        notes: original.notes,
        tagIds: original.tagIds,
      }
    : undefined;
  return (
    <AddEntryForm
      key={fromId ?? "new"}
      today={todayIn()}
      categories={categories}
      paymentMethods={paymentMethods}
      tags={tags}
      people={people.map((p) => p.name)}
      suggestions={suggestions}
      defaultPaymentMethodId={lastCard}
      prefill={prefill}
    />
  );
}

/** Phone-first add screen: full screen on a phone, a centred card on a computer. */
export default function AddEntryPage({ searchParams }: { searchParams: Promise<{ from?: string | string[] }> }) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pb-6 pt-[calc(1.25rem+env(safe-area-inset-top))] sm:my-10 sm:flex-none sm:frost-card sm:p-6">
      <div className="mb-3.5 flex items-center justify-between">
        <Link href="/dashboard" aria-label="Close" className="grid size-11 place-items-center rounded-full bg-card/80 text-muted-foreground hover:text-foreground">
          <X className="size-5" aria-hidden="true" />
        </Link>
        <h1 className="text-[17px] font-semibold">New entry</h1>
        <div className="size-11" aria-hidden="true" />
      </div>
      <Suspense fallback={<p className="text-center text-sm text-muted-foreground">Loading…</p>}>
        <Form searchParams={searchParams} />
      </Suspense>
      <p className="mt-4 hidden text-center text-sm text-muted-foreground md:block">
        Catching up on a statement?{" "}
        <Link href="/add/bulk" className="font-medium text-primary-strong hover:underline">
          Add several at once
        </Link>
      </p>
    </main>
  );
}
