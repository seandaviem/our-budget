import { ChevronLeft, ChevronRight, Repeat } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AppHeader } from "@/components/app/app-header";
import { EntryList } from "@/components/entries/entry-list";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/db/client";
import { addMonths, isIsoDate, monthBounds, todayIn } from "@/lib/dates";
import { formatCents } from "@/lib/money";
import { cn } from "@/lib/utils";
import { listCategories, listPaymentMethods } from "@/server/catalog";
import { listDueRules } from "@/server/recurring";
import { requireHousehold } from "@/server/session";
import { listTags, listTransactions, monthSummary, owedToYou, spendingByCategory } from "@/server/transactions";

export const metadata: Metadata = { title: "Dashboard" };

type Search = Promise<{ month?: string | string[] }>;

const monthName = (iso: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", ...opts });

/** "+3.1% vs Nov", or null when there's nothing to compare against. */
function change(current: number, previous: number, label: string): string | null {
  if (previous === 0) return null;
  const pct = ((current - previous) / previous) * 100;
  const rounded = Math.abs(pct) < 10 ? pct.toFixed(1) : pct.toFixed(0);
  return `${pct >= 0 ? "+" : "−"}${rounded.replace("-", "")}% vs ${label}`;
}

async function Dashboard({ searchParams }: { searchParams: Search }) {
  const ctx = await requireHousehold();
  const today = todayIn();
  const thisMonth = monthBounds(today).start;
  const asked = (await searchParams).month;
  const askedDate = typeof asked === "string" && isIsoDate(`${asked}-01`) ? `${asked}-01` : thisMonth;
  const month = askedDate > thisMonth ? thisMonth : askedDate;
  const prevMonth = addMonths(month, -1);
  const lastYear = addMonths(month, -12);
  const isCurrent = month === thisMonth;
  const { end } = monthBounds(month);

  const [summary, prev, yearAgo, owed, recent, categories, paymentMethods, byCategory, due, tags] = await Promise.all([
    monthSummary(db, ctx, month),
    monthSummary(db, ctx, prevMonth),
    monthSummary(db, ctx, lastYear),
    owedToYou(db, ctx),
    listTransactions(db, ctx, { from: month, to: end, limit: 12 }),
    listCategories(db, ctx),
    listPaymentMethods(db, ctx),
    spendingByCategory(db, ctx, month),
    listDueRules(db, ctx, today),
    listTags(db, ctx),
  ]);

  const prevLabel = monthName(prevMonth, { month: "short" });
  const yearLabel = monthName(lastYear, { month: "short", year: "numeric" });
  const compare = (current: number, a: number, b: number) =>
    [change(current, a, prevLabel), change(current, b, yearLabel)].filter(Boolean).join(" · ") || "Nothing to compare yet";
  const savedPct = summary.incomeCents > 0 ? Math.round((summary.netCents / summary.incomeCents) * 100) : null;
  const topSpend = byCategory[0]?.totalCents ?? 0;

  return (
    <div className="flex flex-col gap-5">
      {due.length > 0 ? (
        <Link
          href="/recurring"
          className="flex items-center gap-3 rounded-2xl border border-primary/20 bg-primary/8 px-4.5 py-3.5 text-primary-strong hover:bg-primary/12"
        >
          <Repeat className="size-[18px] shrink-0" aria-hidden="true" />
          <p className="flex-1 text-sm">
            <strong>
              {due.length === 1 ? "1 recurring payment is" : `${due.length} recurring payments are`} ready to log
            </strong>
            : {due.slice(0, 3).map((r) => r.title).join(", ")}
            {due.length > 3 ? "…" : "."}
          </p>
          <span className="shrink-0 text-sm font-semibold">Review</span>
          <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
        </Link>
      ) : null}

      <div className="flex flex-wrap items-center gap-4">
        <div className="flex min-w-64 flex-1 items-center gap-2">
          <Link
            href={`/dashboard?month=${prevMonth.slice(0, 7)}`}
            aria-label="Previous month"
            className="grid size-11 place-items-center rounded-full border border-input bg-card text-foreground hover:bg-muted"
          >
            <ChevronLeft className="size-[18px]" aria-hidden="true" />
          </Link>
          <h1 className="text-[26px] font-bold tracking-tight sm:text-[30px]">{monthName(month, { month: "long", year: "numeric" })}</h1>
          {isCurrent ? (
            <span aria-hidden="true" className="grid size-11 place-items-center rounded-full border border-input bg-card text-muted-foreground/50">
              <ChevronRight className="size-[18px]" />
            </span>
          ) : (
            <Link
              href={`/dashboard?month=${addMonths(month, 1).slice(0, 7)}`}
              aria-label="Next month"
              className="grid size-11 place-items-center rounded-full border border-input bg-card text-foreground hover:bg-muted"
            >
              <ChevronRight className="size-[18px]" aria-hidden="true" />
            </Link>
          )}
        </div>
        {isCurrent ? null : (
          <Link href="/dashboard" className="text-sm font-medium text-primary-strong hover:underline">
            Back to this month
          </Link>
        )}
      </div>

      <section aria-label="Month at a glance" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Income" value={formatCents(summary.incomeCents)} note={compare(summary.incomeCents, prev.incomeCents, yearAgo.incomeCents)} testId="stat-income" />
        <Stat label="Spending" value={formatCents(summary.expenseCents)} note={compare(summary.expenseCents, prev.expenseCents, yearAgo.expenseCents)} testId="stat-spending" />
        <Stat
          label="Net saved"
          value={formatCents(summary.netCents)}
          note={savedPct === null ? "No income logged yet" : `${savedPct}% of income saved`}
          tone="text-primary-strong"
          testId="stat-net"
        />
        <Stat
          label="Owed to you"
          value={formatCents(owed.totalCents)}
          note={owed.count === 0 ? "Nothing expected back" : `${owed.count} ${owed.count === 1 ? "reimbursement" : "reimbursements"} expected`}
          testId="stat-owed"
        />
      </section>

      <div className="flex flex-wrap gap-4">
        <Card className="min-w-0 flex-[999_1_560px]">
          <CardHeader>
            <CardTitle>{isCurrent ? "Recent activity" : `Activity in ${monthName(month, { month: "long" })}`}</CardTitle>
            <Link href="/activity" className="text-sm font-medium text-primary-strong hover:underline">
              See all
            </Link>
          </CardHeader>
          <CardContent>
            <EntryList rows={recent} today={today} categories={categories} paymentMethods={paymentMethods} tags={tags} label="Recent entries" />
          </CardContent>
        </Card>

        <Card className="flex flex-[1_1_300px] flex-col">
          <CardHeader>
            <CardTitle>Spending by category</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col gap-3.5">
            {byCategory.length === 0 ? (
              <p className="text-sm text-muted-foreground">No spending logged this month.</p>
            ) : (
              <ul className="flex flex-col gap-3.5" aria-label="Spending by category">
                {byCategory.slice(0, 8).map((c) => (
                  <li key={c.categoryId} className="text-sm">
                    <div className="flex justify-between gap-3">
                      <span className="truncate font-medium">{c.name}</span>
                      <span className="font-semibold tabular-nums">{formatCents(c.totalCents)}</span>
                    </div>
                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                      <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(4, (c.totalCents / topSpend) * 100)}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-auto rounded-xl bg-warn-bg px-3.5 py-3 text-[13px] leading-snug text-warn-fg">
              Targets, 12-month averages and the cash flow chart arrive with the dashboard update.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Stat({ label, value, note, tone, testId }: { label: string; value: string; note: string; tone?: string; testId: string }) {
  return (
    <div className="frost-card p-4 sm:p-5">
      <p className="text-[13px] font-medium text-muted-foreground">{label}</p>
      <p className={cn("mt-1.5 truncate text-xl font-bold tabular-nums sm:text-[28px]", tone)} data-testid={testId}>
        {value}
      </p>
      <p className="mt-1.5 text-xs text-muted-foreground sm:text-[13px]">{note}</p>
    </div>
  );
}

export default function DashboardPage({ searchParams }: { searchParams: Search }) {
  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-[1240px] flex-1 px-4 pb-12 pt-6 sm:px-8">
        <Suspense fallback={<p className="text-sm text-muted-foreground">Loading your budget…</p>}>
          <Dashboard searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}
