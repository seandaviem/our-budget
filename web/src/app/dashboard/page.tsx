import { ChevronLeft, ChevronRight, Repeat } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AppHeader } from "@/components/app/app-header";
import { BigPurchaseToggle } from "@/components/dashboard/big-purchase-toggle";
import { CashFlowChart, type FlowPoint } from "@/components/dashboard/cash-flow-chart";
import { CategoryTable } from "@/components/dashboard/category-table";
import { OwedList } from "@/components/dashboard/owed-list";
import { EntryList } from "@/components/entries/entry-list";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/db/client";
import { addMonths, monthBounds, todayIn } from "@/lib/dates";
import { formatCents } from "@/lib/money";
import { periodTitle, resolvePeriod, type Period, type PeriodKind } from "@/lib/periods";
import { cn } from "@/lib/utils";
import { listCategories, listPaymentMethods } from "@/server/catalog";
import { cashFlow, categoryBreakdown, firstEntryDate, listOwed, periodSummary, type CategoryRow } from "@/server/insights";
import { listDueRules } from "@/server/recurring";
import { requireHousehold } from "@/server/session";
import { listTags, listTransactions } from "@/server/transactions";

export const metadata: Metadata = { title: "Dashboard" };

type Params = { period?: string | string[]; month?: string | string[]; year?: string | string[]; big?: string | string[] };
type Search = Promise<Params>;

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

const label = (iso: string, opts: Intl.DateTimeFormatOptions) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", ...opts });

/** "+3.1% vs Nov", or null when there's nothing to compare against. */
function change(current: number, previous: number, against: string): string | null {
  if (previous === 0) return null;
  const pct = ((current - previous) / previous) * 100;
  const rounded = Math.abs(pct) < 10 ? pct.toFixed(1) : pct.toFixed(0);
  return `${pct >= 0 ? "+" : "−"}${rounded.replace("-", "")}% vs ${against}`;
}

/** The dashboard link for a period, keeping the big-purchase choice. */
function hrefFor(params: string | null, big: boolean) {
  const parts = [params, big ? "big=1" : null].filter(Boolean);
  return parts.length ? `/dashboard?${parts.join("&")}` : "/dashboard";
}

function currentParams(p: Period): string | null {
  if (p.kind === "year") return `period=year&year=${p.from.slice(0, 4)}`;
  if (p.kind === "all") return "period=all";
  return p.current ? null : `month=${p.from.slice(0, 7)}`;
}

/** The chart's range: 12 months to the selected month, the year's months, or years for all time. */
function chartRange(p: Period, today: string): { from: string; to: string; grain: "month" | "year"; title: string } {
  if (p.kind === "month") return { from: addMonths(p.anchorMonth, -11), to: monthBounds(p.anchorMonth).end, grain: "month", title: "Cash flow, last 12 months" };
  if (p.kind === "year") return { from: p.from, to: `${p.from.slice(0, 4)}-12-31`, grain: "month", title: `Cash flow, ${p.from.slice(0, 4)}` };
  const years = Number(today.slice(0, 4)) - Number(p.from.slice(0, 4));
  return years >= 1
    ? { from: p.from, to: today, grain: "year", title: "Cash flow by year" }
    : { from: monthBounds(p.from).start, to: today, grain: "month", title: "Cash flow by month" };
}

/** The category furthest above its 12-month average in the anchor month, if any is notably over. */
function biggestJump(rows: CategoryRow[]) {
  return rows
    .filter((r) => (r.averageCents ?? 0) >= 2000 && r.thisMonthCents > 0)
    .map((r) => ({ name: r.name, pct: Math.round(((r.thisMonthCents - r.averageCents!) / r.averageCents!) * 100) }))
    .filter((r) => r.pct >= 20)
    .sort((a, b) => b.pct - a.pct)[0];
}

async function Dashboard({ searchParams }: { searchParams: Search }) {
  const ctx = await requireHousehold();
  const today = todayIn();
  const params = await searchParams;
  const big = one(params.big) === "1";
  const first = await firstEntryDate(db, ctx);
  const period = resolvePeriod({ period: one(params.period), month: one(params.month), year: one(params.year) }, today, first);
  const chart = chartRange(period, today);
  // The side card sums the year so far for a month, or the whole period otherwise.
  const side =
    period.kind === "month"
      ? { from: `${period.from.slice(0, 4)}-01-01`, to: period.current ? today : period.to, title: period.current ? "Year to date" : `${period.from.slice(0, 4)} through ${label(period.from, { month: "short" })}` }
      : { from: period.from, to: period.to, title: period.kind === "year" ? (period.current ? "Year to date" : period.from.slice(0, 4)) : "All time" };
  const opts = { includeExcluded: big };

  const [summary, previous, yearAgo, sideSummary, flow, breakdown, [owed, owedEntries], recent, categories, paymentMethods, due, tags] = await Promise.all([
    periodSummary(db, ctx, period.from, period.to, opts),
    period.previous ? periodSummary(db, ctx, period.previous.from, period.previous.to, opts) : null,
    period.yearAgo ? periodSummary(db, ctx, period.yearAgo.from, period.yearAgo.to, opts) : null,
    periodSummary(db, ctx, side.from, side.to, opts),
    cashFlow(db, ctx, chart.from, chart.to, { grain: chart.grain, includeExcluded: big }),
    categoryBreakdown(db, ctx, { from: period.from, to: period.to, anchorMonth: period.anchorMonth, includeExcluded: big }),
    listOwed(db, ctx).then(async (rows) => {
      const ids = [...new Set(rows.map((r) => r.transactionId))];
      return [rows, ids.length ? await listTransactions(db, ctx, { ids, limit: 500 }) : []] as const;
    }),
    listTransactions(db, ctx, { from: period.from, to: period.to, limit: 12 }),
    listCategories(db, ctx),
    listPaymentMethods(db, ctx),
    listDueRules(db, ctx, today),
    listTags(db, ctx),
  ]);

  const compare = (pick: (s: NonNullable<typeof previous>) => number, current: number) => {
    if (period.kind === "all") return `About ${formatCents(Math.round(current / Math.max(period.months, 1)))} a month`;
    const notes = [
      previous && period.previous ? change(current, pick(previous), period.previous.label) : null,
      yearAgo && period.yearAgo ? change(current, pick(yearAgo), period.yearAgo.label) : null,
    ].filter(Boolean);
    return notes.join(" · ") || "Nothing to compare yet";
  };
  const savedPct = summary.incomeCents > 0 ? Math.round((summary.netCents / summary.incomeCents) * 100) : null;
  const sideSavedPct = sideSummary.incomeCents > 0 ? Math.round((sideSummary.netCents / sideSummary.incomeCents) * 100) : null;
  const owedTotal = owed.reduce((s, r) => s + r.amountCents, 0);
  const thisMonth = monthBounds(today).start;
  const points: FlowPoint[] = flow.map((p) => {
    const iso = chart.grain === "month" ? `${p.key}-01` : `${p.key}-01-01`;
    return {
      ...p,
      label: chart.grain === "month" ? label(iso, { month: "long", year: "numeric" }) : p.key,
      short: chart.grain === "month" ? label(iso, { month: "narrow" }) : `’${p.key.slice(2)}`,
      current: chart.grain === "month" ? iso === (period.kind === "month" ? period.anchorMonth : thisMonth) : p.key === today.slice(0, 4),
    };
  });
  const jump = biggestJump(breakdown);
  const title = periodTitle(period);
  const tabs: { kind: PeriodKind; label: string; params: string | null }[] = [
    { kind: "month", label: "Month", params: null },
    { kind: "year", label: "Year", params: "period=year" },
    { kind: "all", label: "All time", params: "period=all" },
  ];

  return (
    <div className="flex flex-col gap-5">
      {due.length > 0 ? (
        <Link
          href="/recurring"
          className="flex items-center gap-3 rounded-2xl border border-primary/20 bg-primary/8 px-4.5 py-3.5 text-primary-strong hover:bg-primary/12"
        >
          <Repeat className="size-[18px] shrink-0" aria-hidden="true" />
          <p className="flex-1 text-sm">
            <strong>{due.length === 1 ? "1 recurring payment is" : `${due.length} recurring payments are`} ready to log</strong>
            : {due.slice(0, 3).map((r) => r.title).join(", ")}
            {due.length > 3 ? "…" : "."}
          </p>
          <span className="shrink-0 text-sm font-semibold">Review</span>
          <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
        </Link>
      ) : null}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-1 basis-full items-center gap-2 sm:basis-auto">
          {period.prevParam ? (
            <Link
              href={hrefFor(period.prevParam, big)}
              aria-label={period.kind === "year" ? "Previous year" : "Previous month"}
              className="grid size-10 shrink-0 place-items-center rounded-full border border-input bg-card text-foreground hover:bg-muted sm:size-11"
            >
              <ChevronLeft className="size-[18px]" aria-hidden="true" />
            </Link>
          ) : null}
          <h1 className="truncate whitespace-nowrap text-[22px] font-bold tracking-tight sm:text-[30px]">{title}</h1>
          {period.kind === "all" ? null : period.nextParam ? (
            <Link
              href={hrefFor(period.nextParam, big)}
              aria-label={period.kind === "year" ? "Next year" : "Next month"}
              className="grid size-10 shrink-0 place-items-center rounded-full border border-input bg-card text-foreground hover:bg-muted sm:size-11"
            >
              <ChevronRight className="size-[18px]" aria-hidden="true" />
            </Link>
          ) : (
            <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full border border-input bg-card text-muted-foreground/50 sm:size-11">
              <ChevronRight className="size-[18px]" />
            </span>
          )}
          {period.current || period.kind === "all" ? null : (
            <Link
              href={hrefFor(period.kind === "year" ? "period=year" : null, big)}
              className="ml-1 hidden whitespace-nowrap text-sm font-medium text-primary-strong hover:underline md:inline"
            >
              Back to {period.kind === "year" ? "this year" : "this month"}
            </Link>
          )}
        </div>
        <nav aria-label="Period" className="flex rounded-full bg-muted p-1">
          {tabs.map((t) => (
            <Link
              key={t.kind}
              href={hrefFor(t.params, big)}
              aria-current={period.kind === t.kind ? "page" : undefined}
              className="flex h-9 items-center rounded-full px-4 text-sm font-medium text-muted-foreground aria-[current=page]:seg-thumb aria-[current=page]:font-semibold aria-[current=page]:text-foreground"
            >
              {t.label}
            </Link>
          ))}
        </nav>
        <BigPurchaseToggle checked={big} href={hrefFor(currentParams(period), !big)} />
      </div>

      <section aria-label="At a glance" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Income" value={formatCents(summary.incomeCents)} note={compare((s) => s.incomeCents, summary.incomeCents)} testId="stat-income" />
        <Stat label="Spending" value={formatCents(summary.expenseCents)} note={compare((s) => s.expenseCents, summary.expenseCents)} testId="stat-spending" />
        <Stat
          label="Net saved"
          value={formatCents(summary.netCents)}
          note={savedPct === null ? "No income logged yet" : `${savedPct}% of income saved`}
          tone="text-primary-strong"
          testId="stat-net"
        />
        <Stat
          label="Owed to you"
          value={formatCents(owedTotal)}
          note={owed.length === 0 ? "Nothing expected back" : `${owed.length} ${owed.length === 1 ? "reimbursement" : "reimbursements"} expected`}
          testId="stat-owed"
        />
      </section>

      <div className="flex flex-wrap gap-4">
        <CashFlowChart title={chart.title} points={points} />
        <section className="frost-card flex flex-[1_1_300px] flex-col gap-3.5 p-5" aria-labelledby="side-title">
          <h2 id="side-title" className="text-[17px] font-semibold">
            {side.title}
          </h2>
          <SideRow label="Income" value={formatCents(sideSummary.incomeCents)} />
          <SideRow label="Spending" value={formatCents(sideSummary.expenseCents)} />
          <SideRow label={big ? "Big purchases (included)" : "Big purchases (left out)"} value={formatCents(sideSummary.bigPurchaseCents)} />
          <div className="h-px bg-border" />
          <SideRow
            label="Saved"
            value={`${formatCents(sideSummary.netCents)}${sideSavedPct === null ? "" : ` · ${sideSavedPct}%`}`}
            tone="text-primary-strong"
          />
          {jump ? (
            <p className="mt-auto rounded-xl bg-warn-bg px-3.5 py-3 text-[13px] leading-snug text-warn-fg">
              <strong>{jump.name}</strong> is {jump.pct}% above its 12-month average{" "}
              {period.anchorMonth === thisMonth ? "this month" : `in ${label(period.anchorMonth, { month: "long" })}`}.
            </p>
          ) : null}
        </section>
      </div>

      <CategoryTable
        rows={breakdown}
        months={period.months}
        periodLabel={period.kind === "month" ? "" : period.months === 1 ? "1 month" : `${period.months} months`}
      />

      <div className="flex flex-wrap gap-4">
        <Card className="min-w-0 flex-[999_1_560px]">
          <CardHeader>
            <CardTitle>{period.current ? "Recent activity" : `Activity in ${title}`}</CardTitle>
            <Link href="/activity" className="text-sm font-medium text-primary-strong hover:underline">
              See all
            </Link>
          </CardHeader>
          <CardContent>
            <EntryList rows={recent} today={today} categories={categories} paymentMethods={paymentMethods} tags={tags} label="Recent entries" />
          </CardContent>
        </Card>
        <OwedList rows={owed} entries={owedEntries} today={today} categories={categories} paymentMethods={paymentMethods} tags={tags} />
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

function SideRow({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="flex justify-between gap-3 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <strong className={cn("tabular-nums", tone)}>{value}</strong>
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
