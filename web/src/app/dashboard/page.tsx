import type { Metadata } from "next";
import { Suspense } from "react";
import { AppHeader } from "@/components/app/app-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/db/client";
import { todayIn } from "@/lib/dates";
import { formatCents } from "@/lib/money";
import { listCategories, listPaymentMethods } from "@/server/catalog";
import { listDueRules } from "@/server/recurring";
import { requireHousehold } from "@/server/session";
import { listTransactions, monthSummary } from "@/server/transactions";
import { AddTransactionForm } from "./add-transaction-form";
import { TransactionList } from "./transaction-list";

export const metadata: Metadata = { title: "Dashboard" };

async function Dashboard() {
  const ctx = await requireHousehold();
  const today = todayIn();
  const [summary, recent, categories, paymentMethods, due] = await Promise.all([
    monthSummary(db, ctx, today),
    listTransactions(db, ctx, { limit: 20 }),
    listCategories(db, ctx),
    listPaymentMethods(db, ctx),
    listDueRules(db, ctx, today),
  ]);
  const monthLabel = new Date(`${summary.start}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <div className="space-y-6">
      {due.length > 0 ? (
        <p className="rounded-lg border border-primary/30 bg-primary/10 px-4 py-3 text-sm" role="status">
          {due.length === 1 ? "1 recurring payment is" : `${due.length} recurring payments are`} ready to review.
        </p>
      ) : null}

      <section aria-label={`${monthLabel} at a glance`} className="grid gap-4 sm:grid-cols-3">
        <Stat label="Income" value={formatCents(summary.incomeCents)} tone="text-income" />
        <Stat label="Spending" value={formatCents(summary.expenseCents)} tone="text-expense" />
        <Stat label="Net" value={formatCents(summary.netCents)} />
      </section>

      <div className="grid gap-6 lg:grid-cols-[22rem_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Add an entry</CardTitle>
          </CardHeader>
          <CardContent>
            <AddTransactionForm today={today} categories={categories} paymentMethods={paymentMethods} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Recent entries</CardTitle>
          </CardHeader>
          <CardContent>
            <TransactionList rows={recent} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <Card className="p-5">
      <p className="text-sm text-muted-foreground">{label} this month</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${tone ?? ""}`} data-testid={`stat-${label.toLowerCase()}`}>
        {value}
      </p>
    </Card>
  );
}

export default function DashboardPage() {
  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 p-4 sm:p-6">
        <Suspense fallback={<p className="text-sm text-muted-foreground">Loading your budget…</p>}>
          <Dashboard />
        </Suspense>
      </main>
    </>
  );
}
