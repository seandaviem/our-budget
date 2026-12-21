import { ChevronRight, Repeat } from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { Suspense } from "react";
import { AppHeader } from "@/components/app/app-header";
import { BigPurchaseToggle } from "@/components/dashboard/big-purchase-toggle";
import { CardFilter } from "@/components/dashboard/card-filter";
import { CashFlowChart } from "@/components/dashboard/cash-flow-chart";
import { CategoryTable } from "@/components/dashboard/category-table";
import { OwedList } from "@/components/dashboard/owed-list";
import { PeriodHeader } from "@/components/dashboard/period-header";
import { RankedList } from "@/components/dashboard/ranked-list";
import { EntryList } from "@/components/entries/entry-list";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/db/client";
import { readView, viewHref } from "@/lib/dashboard-view";
import { monthBounds, todayIn } from "@/lib/dates";
import { filtersToQuery } from "@/lib/filters";
import { toFlowPoints } from "@/lib/flow-points";
import { formatCents } from "@/lib/money";
import { chartRange, monthPace, periodTitle, resolvePeriod, type Period } from "@/lib/periods";
import { categorySlugs } from "@/lib/slugs";
import { cn } from "@/lib/utils";
import { listCategories, listPaymentMethods } from "@/server/catalog";
import { cashFlow, categoryBreakdown, firstEntryDate, listOwed, periodSummary, topItems, type CategoryRow } from "@/server/insights";
import { listDueRules } from "@/server/recurring";
import { requireHousehold } from "@/server/session";
import { listTags, listTransactions } from "@/server/transactions";

export const metadata: Metadata = { title: "Dashboard" };

type Params = Record<string, string | string[] | undefined>;
type Search = Promise<Params>;


const label = (iso: string, opts: Intl.DateTimeFormatOptions) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", ...opts });

/** "+3.1% vs Nov", or null when there's nothing to compare against. */
function change(current: number, previous: number, against: string): string | null {
  if (previous === 0) return null;
  const pct = ((current - previous) / previous) * 100;
  const rounded = Math.abs(pct) < 10 ? pct.toFixed(1) : pct.toFixed(0);
  return `${pct >= 0 ? "+" : "−"}${rounded.replace("-", "")}% vs ${against}`;
}

function currentParams(p: Period): string | null {
  if (p.kind === "year") return `period=year&year=${p.from.slice(0, 4)}`;
  if (p.kind === "all") return "period=all";
  return p.current ? null : `month=${p.from.slice(0, 7)}`;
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
  const view = readView(await searchParams);
  const { big, card } = view;
  const keep = { big, card };
  const first = await firstEntryDate(db, ctx);
  const period = resolvePeriod({ period: view.period, month: view.month, year: view.year }, today, first);
  const chart = chartRange(period, today);
  // The side card sums the year so far for a month, or the whole period otherwise.
  const side =
    period.kind === "month"
      ? { from: `${period.from.slice(0, 4)}-01-01`, to: period.current ? today : period.to, title: period.current ? "Year to date" : `${period.from.slice(0, 4)} through ${label(period.from, { month: "short" })}` }
      : { from: period.from, to: period.to, title: period.kind === "year" ? (period.current ? "Year to date" : period.from.slice(0, 4)) : "All time" };
  const opts = { includeExcluded: big, paymentMethodId: card ?? null };

  const [summary, previous, yearAgo, sideSummary, flow, breakdown, [owed, owedEntries], recent, allCategories, paymentMethods, due, tags, top] = await Promise.all([
    periodSummary(db, ctx, period.from, period.to, opts),
    period.previous ? periodSummary(db, ctx, period.previous.from, period.previous.to, opts) : null,
    period.yearAgo ? periodSummary(db, ctx, period.yearAgo.from, period.yearAgo.to, opts) : null,
    periodSummary(db, ctx, side.from, side.to, opts),
    cashFlow(db, ctx, chart.from, chart.to, { grain: chart.grain, ...opts }),
    categoryBreakdown(db, ctx, { from: period.from, to: period.to, anchorMonth: period.anchorMonth, ...opts }),
    listOwed(db, ctx).then(async (rows) => {
      const ids = [...new Set(rows.map((r) => r.transactionId))];
      return [rows, ids.length ? await listTransactions(db, ctx, { ids, limit: 500 }) : []] as const;
    }),
    listTransactions(db, ctx, { from: period.from, to: period.to, paymentMethodId: card, limit: 12 }),
    listCategories(db, ctx, { includeArchived: true }),
    listPaymentMethods(db, ctx),
    listDueRules(db, ctx, today),
    listTags(db, ctx),
    topItems(db, ctx, { from: period.from, to: period.to, ...opts }, 6),
  ]);
  const categories = allCategories.filter((c) => !c.archivedAt);

  const compare = (pick: (s: NonNullable<typeof previous>) => number, current: number) => {
    if (period.kind === "all") return `About ${formatCents(Math.round(current / Math.max(period.months, 1)))} a month`;
    const notes = [
      previous && period.previous ? change(current, pick(previous), period.previous.label) : null,
      yearAgo && period.yearAgo ? change(current, pick(yearAgo), period.yearAgo.label) : null,
    ].filter(Boolean);
    if (notes.length === 0) return "No history yet";
    // Phones show the first comparison only, so the note stays on one line.
    return (
      <>
        {notes[0]}
        {notes[1] ? <span className="hidden sm:inline"> · {notes[1]}</span> : null}
      </>
    );
  };
  const savedPct = summary.incomeCents > 0 ? Math.round((summary.netCents / summary.incomeCents) * 100) : null;
  const sideSavedPct = sideSummary.incomeCents > 0 ? Math.round((sideSummary.netCents / sideSummary.incomeCents) * 100) : null;
  const owedTotal = owed.reduce((s, r) => s + r.amountCents, 0);
  const thisMonth = monthBounds(today).start;
  const pace = period.kind === "month" ? monthPace(summary.expenseCents, today, period.anchorMonth) : null;
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));
  const categoryQuery = viewHref("", currentParams(period), keep);
  const topTotal = summary.expenseCents;
  const points = toFlowPoints(flow, chart.grain, period, today);
  const jump = biggestJump(breakdown);
  const title = periodTitle(period);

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

      <PeriodHeader period={period} href={(p) => viewHref("/dashboard", p, keep)}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {paymentMethods.length > 1 ? (
            <CardFilter
              value={card ?? ""}
              options={[
                { id: "", name: "All cards", href: viewHref("/dashboard", currentParams(period), { big }) },
                ...paymentMethods.map((c) => ({ id: c.id, name: c.name, href: viewHref("/dashboard", currentParams(period), { big, card: c.id }) })),
              ]}
            />
          ) : null}
          <BigPurchaseToggle checked={big} href={viewHref("/dashboard", currentParams(period), { big: !big, card })} />
        </div>
      </PeriodHeader>

      <section aria-label="At a glance" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Income" value={formatCents(summary.incomeCents)} note={compare((s) => s.incomeCents, summary.incomeCents)} testId="stat-income" />
        <Stat
          label="Spending"
          value={formatCents(summary.expenseCents)}
          // Partway through this month, where it's headed says more than a comparison with a whole month.
          note={pace && pace > summary.expenseCents ? `On pace for ${formatCents(pace)}` : compare((s) => s.expenseCents, summary.expenseCents)}
          testId="stat-spending"
        />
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
          note={owed.length === 0 ? "None expected" : `${owed.length} ${owed.length === 1 ? "payback" : "paybacks"} expected`}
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

      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-[999_1_560px]">
          <CategoryTable
            rows={breakdown}
            months={period.months}
            periodLabel={period.kind === "month" ? "" : period.months === 1 ? "1 month" : `${period.months} months`}
            slugs={Object.fromEntries(categorySlugs(allCategories))}
            linkQuery={categoryQuery}
          />
        </div>
        <Card className="min-w-0 flex-[1_1_300px]">
          <CardHeader>
            <CardTitle>Top spending</CardTitle>
            <span className="text-[13px] text-muted-foreground">By item</span>
          </CardHeader>
          <CardContent>
            {top.length ? (
              <RankedList
                label="Top spending by item"
                totalCents={topTotal}
                rows={top.map((it) => ({
                  key: it.key,
                  label: it.title,
                  detail: `${it.count} ${it.count === 1 ? "time" : "times"} · ${it.categoryCount > 1 ? `${it.categoryCount} categories` : (categoryName.get(it.categoryId) ?? "Archived category")}`,
                  cents: it.totalCents,
                  href: `/activity${filtersToQuery({ q: it.title.trim(), from: period.from, to: period.to, paymentMethodId: card, type: "expense" })}`,
                }))}
              />
            ) : (
              <p className="py-4 text-sm text-muted-foreground">No spending in {title} yet.</p>
            )}
          </CardContent>
        </Card>
      </div>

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

function Stat({ label, value, note, tone, testId }: { label: string; value: string; note: ReactNode; tone?: string; testId: string }) {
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
