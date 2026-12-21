import type { Metadata } from "next";
import { Suspense } from "react";
import { AppHeader } from "@/components/app/app-header";
import { EntryList } from "@/components/entries/entry-list";
import { Card, CardContent } from "@/components/ui/card";
import { db } from "@/db/client";
import { todayIn } from "@/lib/dates";
import { listCategories, listPaymentMethods } from "@/server/catalog";
import { requireHousehold } from "@/server/session";
import { listTags, listTransactions } from "@/server/transactions";

export const metadata: Metadata = { title: "Activity" };

const LIMIT = 200;

async function Activity() {
  const ctx = await requireHousehold();
  const today = todayIn();
  const [rows, categories, paymentMethods, tags] = await Promise.all([
    listTransactions(db, ctx, { limit: LIMIT }),
    listCategories(db, ctx),
    listPaymentMethods(db, ctx),
    listTags(db, ctx),
  ]);
  return (
    <Card>
      <CardContent className="pt-5">
        <EntryList rows={rows} today={today} categories={categories} paymentMethods={paymentMethods} tags={tags} label="All entries" groupByDay />
        {rows.length === LIMIT ? (
          <p className="pt-4 text-center text-sm text-muted-foreground">Showing your latest {LIMIT} entries. Search and filters are coming next.</p>
        ) : null}
      </CardContent>
    </Card>
  );
}

export default function ActivityPage() {
  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 space-y-4 p-4 sm:p-6">
        <h1 className="text-xl font-semibold">Activity</h1>
        <Suspense fallback={<p className="text-sm text-muted-foreground">Loading entries…</p>}>
          <Activity />
        </Suspense>
      </main>
    </>
  );
}
