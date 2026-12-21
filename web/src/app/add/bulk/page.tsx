import type { Metadata } from "next";
import { Suspense } from "react";
import { AppHeader } from "@/components/app/app-header";
import { BulkGrid } from "@/components/entries/bulk-grid";
import { db } from "@/db/client";
import { todayIn } from "@/lib/dates";
import { listCategories, listPaymentMethods } from "@/server/catalog";
import { requireHousehold } from "@/server/session";
import { lastPaymentMethodId } from "@/server/transactions";

export const metadata: Metadata = { title: "Add several entries" };

async function Grid() {
  const ctx = await requireHousehold();
  const [categories, paymentMethods, lastCard] = await Promise.all([listCategories(db, ctx), listPaymentMethods(db, ctx), lastPaymentMethodId(db, ctx)]);
  return <BulkGrid today={todayIn()} categories={categories} paymentMethods={paymentMethods} defaultPaymentMethodId={lastCard} />;
}

/** Spreadsheet-style entry for a computer: catch up on a statement in one go. */
export default function BulkAddPage() {
  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 space-y-4 p-4 sm:p-6">
        <div>
          <h1 className="text-xl font-semibold">Add several entries</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Tab across, Enter to go down a row. You can paste rows copied from a spreadsheet or bank statement, in the column order shown.
          </p>
        </div>
        <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
          <Grid />
        </Suspense>
      </main>
    </>
  );
}
