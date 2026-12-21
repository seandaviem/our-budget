import { ArrowLeft, List } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { type ReactNode, Suspense } from "react";
import { AppHeader } from "@/components/app/app-header";
import { BigPurchaseToggle } from "@/components/dashboard/big-purchase-toggle";
import { CardFilter } from "@/components/dashboard/card-filter";
import { CashFlowChart } from "@/components/dashboard/cash-flow-chart";
import { PeriodHeader } from "@/components/dashboard/period-header";
import { RankedList } from "@/components/dashboard/ranked-list";
import { EntryList } from "@/components/entries/entry-list";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/db/client";
import { readView, viewHref } from "@/lib/dashboard-view";
import { todayIn } from "@/lib/dates";
import { filtersToQuery } from "@/lib/filters";
import { toFlowPoints } from "@/lib/flow-points";
import { formatCents } from "@/lib/money";
import { chartRange, monthPace, periodTitle, resolvePeriod } from "@/lib/periods";
import { categorySlugs } from "@/lib/slugs";
import { cn } from "@/lib/utils";
import { listCategories, listPaymentMethods } from "@/server/catalog";
import { biggestPurchaseIds, cashFlow, categoryBreakdown, categoryInfo, firstEntryDate, periodSummary, spendingByCard, topItems } from "@/server/insights";
import { requireHousehold } from "@/server/session";
import { listTags, listTransactions, summarizeTransactions } from "@/server/transactions";

export const metadata: Metadata = { title: "Category" };

type Search = Promise<Record<string, string | string[] | undefined>>;
type Params = Promise<{ category: string }>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function queryString(search: Record<string, string | string[] | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(search)) for (const one of [v].flat()) if (one !== undefined) q.append(k, one);
  const s = q.toString();
  return s ? `?${s}` : "";
}

function pctChange(current: number, previous: number): string | null {
  if (previous <= 0) return null;
  const pct = Math.round(((current - previous) / previous) * 100);
  return `${pct >= 0 ? "+" : "−"}${Math.abs(pct)}%`;
}

async function CategoryDetail({ params, searchParams }: { params: Params; searchParams: Search }) {
  const { category: slug } = await params;
  const ctx = await requireHousehold();
  const search = await searchParams;
  const view = readView(search);
  const today = todayIn();
  const allCategories = await listCategories(db, ctx, { includeArchived: true });
  const slugs = categorySlugs(allCategories);
  // Older links used the category's id; send those to its name.
  if (UUID.test(slug) && slugs.has(slug)) redirect(`/dashboard/${slugs.get(slug)}${queryString(search)}`);
  const id = [...slugs].find(([, s]) => s === decodeURIComponent(slug).toLowerCase())?.[0];
  if (!id) notFound();
  const [info, first] = await Promise.all([categoryInfo(db, ctx, id), firstEntryDate(db, ctx)]);
  if (!info) notFound();
  const categories = allCategories.filter((c) => !c.archivedAt);

  const period = resolvePeriod({ period: view.period, month: view.month, year: view.year }, today, first);
  const chart = chartRange(period, today);
  const scope = { categoryId: id, paymentMethodId: view.card ?? null, includeExcluded: view.big };

  const [summary, previous, flow, breakdown, cards, paymentMethods, tags] = await Promise.all([
    periodSummary(db, ctx, period.from, period.to, scope),
    period.previous ? periodSummary(db, ctx, period.previous.from, period.previous.to, scope) : null,
    cashFlow(db, ctx, chart.from, chart.to, { grain: chart.grain, ...scope }),
    categoryBreakdown(db, ctx, { from: period.from, to: period.to, anchorMonth: period.anchorMonth, includeExcluded: view.big, paymentMethodId: view.card }),
    listPaymentMethods(db, ctx, { includeArchived: true }),
    listPaymentMethods(db, ctx),
    listTags(db, ctx),
  ]);

  // An income category (like Salary) shows what came in instead.
  const income = summary.incomeCents > summary.expenseCents;
  const type = income ? ("income" as const) : ("expense" as const);
  const totalCents = income ? summary.incomeCents : summary.expenseCents;
  const prevCents = previous ? (income ? previous.incomeCents : previous.expenseCents) : 0;
  const f = { from: period.from, to: period.to, type, ...scope };
  const [items, bigIds, byCard, counted] = await Promise.all([
    topItems(db, ctx, f, 10),
    biggestPurchaseIds(db, ctx, f, 5),
    spendingByCard(db, ctx, f),
    summarizeTransactions(db, ctx, { categoryId: id, paymentMethodId: view.card, from: period.from, to: period.to, type }),
  ]);
  const biggest = bigIds.length ? (await listTransactions(db, ctx, { ids: bigIds, limit: 5 })).sort((a, b) => b.amountCents - a.amountCents) : [];

  const row = breakdown.find((r) => r.categoryId === id);
  const target = info.targetCents ? info.targetCents * period.months : null;
  const average = row?.averageCents ?? null;
  const pace = !income && period.kind === "month" ? monthPace(totalCents, today, period.anchorMonth) : null;
  const title = periodTitle(period);
  const base = `/dashboard/${slugs.get(id)}`;
  const keep = { big: view.big, card: view.card };
  const currentPeriodParams = period.kind === "year" ? `period=year&year=${period.from.slice(0, 4)}` : period.kind === "all" ? "period=all" : period.current ? null : `month=${period.from.slice(0, 7)}`;
  const dashboardHref = viewHref("/dashboard", currentPeriodParams, keep);
  const activityHref = (q?: string) =>
    `/activity${filtersToQuery({ categoryId: id, paymentMethodId: view.card, from: period.from, to: period.to, q, type })}`;
  const cardName = view.card ? cards.find((c) => c.id === view.card)?.name : null;
  const verb = income ? "Received" : "Spent";

  let targetNote: ReactNode = "No target set";
  if (target) {
    const pct = Math.round((totalCents / target) * 100);
    targetNote = (
      <span className={pct > 100 ? "font-medium text-destructive" : undefined}>
        {pct}% of {formatCents(target)}
        {period.kind === "month" ? "" : ` (${period.months} months)`}
      </span>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <PeriodHeader
        period={period}
        href={(p) => viewHref(base, p, keep)}
        titleAs="h2"
        eyebrow={
          <div className="flex flex-col gap-1">
            <Link href={dashboardHref} className="flex w-fit items-center gap-1.5 text-sm font-medium text-primary-strong hover:underline">
              <ArrowLeft className="size-4" aria-hidden="true" />
              Dashboard
            </Link>
            <h1 className="text-[15px] font-semibold uppercase tracking-wider text-muted-foreground">
              {info.name}
              {info.archivedAt ? " (archived)" : ""}
              {cardName ? <span className="normal-case tracking-normal"> · {cardName}</span> : null}
            </h1>
          </div>
        }
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <CardFilter
            value={view.card ?? ""}
            options={[
              { id: "", name: "All cards", href: viewHref(base, currentPeriodParams, { big: view.big }) },
              ...paymentMethods.map((c) => ({ id: c.id, name: c.name, href: viewHref(base, currentPeriodParams, { big: view.big, card: c.id }) })),
            ]}
          />
          <BigPurchaseToggle checked={view.big} href={viewHref(base, currentPeriodParams, { big: !view.big, card: view.card })} />
        </div>
      </PeriodHeader>

      <section aria-label={`${info.name} at a glance`} className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat
          label={verb}
          value={formatCents(totalCents)}
          testId="cat-total"
          note={
            pace && pace > totalCents ? (
              `On pace for ${formatCents(pace)}`
            ) : period.previous && pctChange(totalCents, prevCents) ? (
              `${pctChange(totalCents, prevCents)} vs ${period.previous.label}`
            ) : (
              "No history yet"
            )
          }
        />
        <Stat
          label={!target ? "Target" : totalCents > target ? "Over target" : "Left of target"}
          value={target ? formatCents(Math.abs(target - totalCents)) : "—"}
          note={targetNote}
          testId="cat-target"
        />
        <Stat
          label="Usual month"
          value={average !== null ? formatCents(average) : "—"}
          note={
            average && row && period.kind === "month" && pctChange(row.thisMonthCents, average)
              ? `${pctChange(row.thisMonthCents, average)} this month`
              : "12-month average"
          }
          testId="cat-average"
        />
        <Stat
          label="Entries"
          value={counted.count.toLocaleString("en-US")}
          note={counted.count ? `About ${formatCents(Math.round(totalCents / counted.count))} each` : "None in this period"}
          testId="cat-count"
        />
      </section>

      <div className="flex">
        <CashFlowChart
        title={period.kind === "month" ? `${info.name}, last 12 months` : chart.grain === "year" ? `${info.name} by year` : `${info.name}, ${title}`}
        points={toFlowPoints(flow, chart.grain, period, today).map((p) => (income ? { ...p, expenseCents: p.incomeCents } : p))}
        spendingOnly
        targetCents={chart.grain === "month" && !income ? info.targetCents : null}
        />
      </div>

      <div className="flex flex-wrap items-start gap-4">
        <Card className="min-w-0 flex-[1_1_340px]">
          <CardHeader>
            <CardTitle>Top items</CardTitle>
            <span className="text-[13px] text-muted-foreground">Grouped by name</span>
          </CardHeader>
          <CardContent>
            {items.length ? (
              <RankedList
                label={`Top items in ${info.name}`}
                totalCents={totalCents}
                rows={items.map((it) => ({
                  key: it.key,
                  label: it.title,
                  detail: `${it.count} ${it.count === 1 ? "time" : "times"}${it.count > 1 ? ` · about ${formatCents(Math.round(it.totalCents / it.count))} each` : ""}`,
                  cents: it.totalCents,
                  href: activityHref(it.title.trim()),
                }))}
              />
            ) : (
              <p className="py-4 text-sm text-muted-foreground">Nothing in {info.name} for {title}.</p>
            )}
          </CardContent>
        </Card>

        <div className="flex min-w-0 flex-[1_1_340px] flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Biggest {income ? "deposits" : "purchases"}</CardTitle>
            </CardHeader>
            <CardContent>
              {biggest.length ? (
                <EntryList rows={biggest} today={today} categories={categories} paymentMethods={paymentMethods} tags={tags} label={`Biggest in ${info.name}`} />
              ) : (
                <p className="py-4 text-sm text-muted-foreground">None yet.</p>
              )}
            </CardContent>
          </Card>
          {byCard.length > 1 || (byCard.length === 1 && !view.card) ? (
            <Card>
              <CardHeader>
                <CardTitle>By card</CardTitle>
              </CardHeader>
              <CardContent>
                <RankedList
                  label={`${info.name} by card`}
                  totalCents={totalCents}
                  rows={byCard.map((c) => ({
                    key: c.paymentMethodId ?? "none",
                    label: c.name,
                    detail: `${c.count} ${c.count === 1 ? "entry" : "entries"}`,
                    cents: c.totalCents,
                    href: c.paymentMethodId ? viewHref(base, currentPeriodParams, { big: view.big, card: c.paymentMethodId }) : undefined,
                  }))}
                />
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>

      <Link href={activityHref()} className={cn(buttonVariants({ variant: "secondary" }), "self-center gap-2")}>
        <List className="size-4" aria-hidden="true" />
        See all {counted.count.toLocaleString("en-US")} {counted.count === 1 ? "entry" : "entries"} in Activity
      </Link>
    </div>
  );
}

function Stat({ label, value, note, testId }: { label: string; value: string; note: ReactNode; testId: string }) {
  return (
    <div className="frost-card p-4 sm:p-5">
      <p className="text-[13px] font-medium text-muted-foreground">{label}</p>
      <p className="mt-1.5 truncate text-xl font-bold tabular-nums sm:text-[28px]" data-testid={testId}>
        {value}
      </p>
      <p className="mt-1.5 text-xs text-muted-foreground sm:text-[13px]">{note}</p>
    </div>
  );
}

export default function CategoryPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-[1240px] flex-1 px-4 pb-12 pt-6 sm:px-8">
        <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
          <CategoryDetail params={params} searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}
