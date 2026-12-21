import { Download, Rows3 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AppHeader } from "@/components/app/app-header";
import { ActivityFilters } from "@/components/entries/activity-filters";
import { EntryList } from "@/components/entries/entry-list";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { db } from "@/db/client";
import { todayIn } from "@/lib/dates";
import { filtersToQuery, hasFilters, parseFilters } from "@/lib/filters";
import { formatCents } from "@/lib/money";
import { cn } from "@/lib/utils";
import { listCategories, listPaymentMethods } from "@/server/catalog";
import { requireHousehold } from "@/server/session";
import { listTags, listTransactions, summarizeTransactions } from "@/server/transactions";

export const metadata: Metadata = { title: "Activity" };

const PAGE = 100;

type Search = Promise<Record<string, string | string[] | undefined>>;

/** Archived categories and cards stay findable, marked as such. */
const withArchived = (rows: { id: string; name: string; archivedAt: Date | null }[]) =>
  rows.map((r) => ({ id: r.id, name: r.archivedAt ? `${r.name} (archived)` : r.name }));

async function Activity({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const filters = parseFilters(params);
  const show = Math.min(Math.max(Number(params.show) || PAGE, PAGE), 5000);
  const ctx = await requireHousehold();
  const today = todayIn();
  const [rows, summary, categories, allCategories, paymentMethods, allPaymentMethods, tags] = await Promise.all([
    listTransactions(db, ctx, { ...filters, limit: show }),
    summarizeTransactions(db, ctx, filters),
    listCategories(db, ctx),
    listCategories(db, ctx, { includeArchived: true }),
    listPaymentMethods(db, ctx),
    listPaymentMethods(db, ctx, { includeArchived: true }),
    listTags(db, ctx),
  ]);
  const filtered = hasFilters(filters);
  const query = filtersToQuery(filters);
  const more = new URLSearchParams(query.slice(1));
  more.set("show", String(show + PAGE));

  const parts = [`${summary.count.toLocaleString("en-US")} ${summary.count === 1 ? "entry" : "entries"}`];
  if (summary.spentCents) parts.push(`${formatCents(summary.spentCents)} spent`);
  if (summary.incomeCents) parts.push(`${formatCents(summary.incomeCents)} income`);

  return (
    <>
      <ActivityFilters
        filters={filters}
        today={today}
        categories={withArchived(allCategories)}
        paymentMethods={withArchived(allPaymentMethods)}
        tags={tags}
      />
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <p className="text-sm text-muted-foreground" role="status" data-testid="activity-summary">
          {parts.join(" · ")}
        </p>
        <a
          href={`/activity/export${query}`}
          className={buttonVariants({ variant: "ghost", size: "sm", className: "-mr-2 gap-1.5" })}
          download
        >
          <Download className="size-4" aria-hidden="true" />
          <span>
            <span className="sr-only sm:not-sr-only">Export </span>CSV
          </span>
        </a>
      </div>
      <Card>
        <CardContent className="pt-5">
          {rows.length === 0 && filtered ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Nothing matches those filters. Try fewer words or clear a filter.</p>
          ) : (
            <EntryList rows={rows} today={today} categories={categories} paymentMethods={paymentMethods} tags={tags} label="All entries" groupByDay />
          )}
          {rows.length < summary.count ? (
            <div className="pt-4 text-center">
              <Link href={`/activity?${more}`} scroll={false} className={buttonVariants({ variant: "secondary" })}>
                Show more ({(summary.count - rows.length).toLocaleString("en-US")} left)
              </Link>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </>
  );
}

export default function ActivityPage({ searchParams }: { searchParams: Search }) {
  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 space-y-4 p-4 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-xl font-semibold">Activity</h1>
          <Link href="/add/bulk" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "hidden gap-1.5 md:inline-flex")}>
            <Rows3 className="size-4" aria-hidden="true" />
            Add several
          </Link>
        </div>
        <Suspense fallback={<p className="text-sm text-muted-foreground">Loading entries…</p>}>
          <Activity searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}
