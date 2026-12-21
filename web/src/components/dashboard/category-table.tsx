"use client";

import { ChevronRight, Sparkles } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { setTargetsAction } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { MoneyInput } from "@/components/ui/money-input";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { centsToField } from "@/lib/amount-input";
import { formatCents } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { CategoryRow } from "@/server/insights";

/** Rounds a suggested target to a tidy figure: the nearest $5 under $200, else $10. */
export function suggestTarget(averageCents: number) {
  const unit = averageCents < 20000 ? 500 : 1000;
  return Math.max(unit, Math.round(averageCents / unit) * unit);
}

const wholeDollars = (cents: number) => formatCents(cents).replace(/\.00$/, "");

function Sparkline({ values, over }: { values: number[]; over: boolean }) {
  const max = Math.max(...values, 1);
  const pts = values.map((v, i) => `${2 + (i * 76) / Math.max(values.length - 1, 1)},${22 - (v / max) * 18}`).join(" ");
  return (
    <svg width="80" height="24" viewBox="0 0 80 24" aria-hidden="true" className="inline-block">
      <polyline points={pts} fill="none" className={over ? "stroke-chart-spending" : "stroke-chart-income"} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function OfTarget({ spent, target }: { spent: number; target: number | null }) {
  if (target === null) return <span className="text-xs text-muted-foreground">No target</span>;
  const pct = Math.round((spent / target) * 100);
  const over = pct > 100;
  return (
    <div className="flex items-center gap-2.5">
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
        <div className={cn("h-full rounded-full", over ? "bg-chart-spending" : "bg-chart-income")} style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
      <span className={cn("w-10 text-right text-xs font-semibold tabular-nums", over ? "text-warn-fg" : "text-muted-foreground")}>{pct}%</span>
    </div>
  );
}

/**
 * Spending by category against monthly targets (scaled to the period's length) and
 * the 12-month average. Categories without a target can take a suggested one in one tap.
 */
export function CategoryTable({
  rows,
  months,
  periodLabel,
  slugs,
  linkQuery = "",
}: {
  rows: CategoryRow[];
  months: number;
  periodLabel: string;
  /** Each category's URL name, like "dining" for /dashboard/dining. */
  slugs: Record<string, string>;
  /** Kept on each category's link (period, card, big purchases), like "?month=2026-11". */
  linkQuery?: string;
}) {
  const href = (id: string) => `/dashboard/${slugs[id] ?? id}${linkQuery}`;
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();
  const scaled = (t: number | null) => (t === null ? null : t * months);
  const missing = rows.filter((r) => r.targetCents === null && (r.averageCents ?? 0) > 0);
  const totalSpent = rows.reduce((s, r) => s + r.spentCents, 0);
  const totalTarget = rows.reduce((s, r) => s + (r.targetCents ?? 0), 0) * months;
  const totalAvg = rows.reduce((s, r) => s + (r.averageCents ?? 0), 0);

  const acceptSuggestions = () =>
    start(async () => {
      const result = await setTargetsAction(missing.map((r) => ({ categoryId: r.categoryId, amount: centsToField(suggestTarget(r.averageCents!)) })));
      if (!result.ok) toast.error(result.formError ?? "Couldn't save those targets.");
      else toast.success(`Set ${result.data.saved} ${result.data.saved === 1 ? "target" : "targets"} from your averages`);
    });

  return (
    <section className="frost-card px-1 pb-1 pt-2">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-1 pt-3">
        <h2 id="categories-title" className="text-[17px] font-semibold">
          Spending by category
          <span className="ml-2 text-sm font-normal text-muted-foreground">{periodLabel}</span>
        </h2>
        {rows.length > 0 ? (
          <button type="button" onClick={() => setEditing(true)} className="text-sm font-medium text-primary-strong hover:underline">
            Edit targets
          </button>
        ) : null}
      </div>

      {missing.length > 0 ? (
        <div className="mx-4 my-2 flex flex-wrap items-center gap-3 rounded-xl bg-primary/8 px-3.5 py-3 text-[13px] text-primary-strong">
          <Sparkles className="size-4 shrink-0" aria-hidden="true" />
          <p className="min-w-48 flex-1">
            {missing.length === 1 ? "1 category has" : `${missing.length} categories have`} no target. Use your 12-month averages as a starting point?
          </p>
          <Button size="sm" disabled={pending} onClick={acceptSuggestions}>
            {pending ? "Saving…" : "Use averages"}
          </Button>
        </div>
      ) : null}

      {rows.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted-foreground">No spending logged in this period.</p>
      ) : (
        <>
          {/* Phones: one card-row per category. */}
          <ul className="divide-y divide-border px-4 sm:hidden" aria-label="Categories">
            {rows.map((r) => (
              <li key={r.categoryId}>
                <Link href={href(r.categoryId)} className="-mx-2 flex items-center gap-2 rounded-xl px-2 py-3 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <span className="min-w-0 flex-1">
                    <span className="flex justify-between gap-3 text-[15px]">
                      <span className="truncate font-medium">{r.name}</span>
                      <span className="font-semibold tabular-nums">{formatCents(r.spentCents)}</span>
                    </span>
                    {r.targetCents !== null ? (
                      <span className="mt-1.5 block">
                        <OfTarget spent={r.spentCents} target={scaled(r.targetCents)} />
                      </span>
                    ) : null}
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {[r.targetCents === null ? "No target" : `Target ${wholeDollars(scaled(r.targetCents)!)}`, r.averageCents === null ? null : `avg ${wholeDollars(r.averageCents)}/mo`]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>

          {/* Wider screens: the full table. */}
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="text-xs uppercase tracking-wide text-muted-foreground">
                  <th scope="col" className="w-[22%] px-4 py-3 text-left font-semibold">
                    Category
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">
                    Spent
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">
                    Target
                  </th>
                  <th scope="col" className="w-[26%] px-4 py-3 text-left font-semibold">
                    Of target
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">
                    12-mo average
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">
                    Last 6 months
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const target = scaled(r.targetCents);
                  return (
                    <tr key={r.categoryId} className="border-t border-border hover:bg-muted/50">
                      <th scope="row" className="px-4 py-3 text-left font-medium">
                        <Link href={href(r.categoryId)} className="group inline-flex items-center gap-1 rounded hover:text-primary-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                          {r.name}
                          <ChevronRight className="size-3.5 text-muted-foreground group-hover:text-primary-strong" aria-hidden="true" />
                        </Link>
                      </th>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatCents(r.spentCents)}</td>
                      <td className="px-4 py-3 text-right text-muted-foreground tabular-nums">{target === null ? "—" : wholeDollars(target)}</td>
                      <td className="px-4 py-3">
                        <OfTarget spent={r.spentCents} target={target} />
                      </td>
                      <td className="px-4 py-3 text-right text-muted-foreground tabular-nums">{r.averageCents === null ? "—" : wholeDollars(r.averageCents)}</td>
                      <td className="px-4 py-3 text-right">
                        <Sparkline values={r.sparkline} over={r.targetCents !== null && r.thisMonthCents > r.targetCents} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-input">
                  <th scope="row" className="px-4 py-3 text-left">
                    Total
                  </th>
                  <td className="px-4 py-3 text-right font-bold tabular-nums" data-testid="category-total">
                    {formatCents(totalSpent)}
                  </td>
                  <td className="px-4 py-3 text-right text-muted-foreground tabular-nums">{totalTarget ? wholeDollars(totalTarget) : "—"}</td>
                  <td />
                  <td className="px-4 py-3 text-right text-muted-foreground tabular-nums">{totalAvg ? wholeDollars(totalAvg) : "—"}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}

      <Sheet open={editing} onOpenChange={setEditing}>
        {editing ? (
          <SheetContent title="Monthly targets" description="What you aim to spend each month. Leave blank for no target.">
            <TargetEditor rows={rows} onDone={() => setEditing(false)} />
          </SheetContent>
        ) : null}
      </Sheet>
    </section>
  );
}

function TargetEditor({ rows, onDone }: { rows: CategoryRow[]; onDone: () => void }) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(rows.map((r) => [r.categoryId, r.targetCents === null ? "" : centsToField(r.targetCents)])),
  );
  const [pending, start] = useTransition();
  const save = () =>
    start(async () => {
      const result = await setTargetsAction(rows.map((r) => ({ categoryId: r.categoryId, amount: values[r.categoryId] ?? "" })));
      if (!result.ok) toast.error(result.formError ?? "Couldn't save targets.");
      else {
        toast.success("Targets saved");
        onDone();
      }
    });
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col divide-y divide-border">
        {rows.map((r) => (
          <li key={r.categoryId} className="flex items-center gap-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-medium">{r.name}</p>
              {r.averageCents ? (
                <button
                  type="button"
                  onClick={() => setValues((v) => ({ ...v, [r.categoryId]: centsToField(suggestTarget(r.averageCents!)) }))}
                  className="text-xs font-medium text-primary-strong hover:underline"
                >
                  Use {wholeDollars(suggestTarget(r.averageCents))} (avg {wholeDollars(r.averageCents)})
                </button>
              ) : (
                <p className="text-xs text-muted-foreground">No history yet</p>
              )}
            </div>
            <MoneyInput
              aria-label={`${r.name} monthly target`}
              value={values[r.categoryId] ?? ""}
              onValueChange={(value) => setValues((v) => ({ ...v, [r.categoryId]: value }))}
              className="h-11 w-32 shrink-0"
            />
          </li>
        ))}
      </ul>
      <Button size="lg" className="w-full" disabled={pending} onClick={save}>
        {pending ? "Saving…" : "Save targets"}
      </Button>
    </div>
  );
}
