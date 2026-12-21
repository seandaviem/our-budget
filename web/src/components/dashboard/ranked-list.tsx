import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { formatCents } from "@/lib/money";

export type RankedRow = {
  key: string;
  label: string;
  /** A second line, like "6 times · Dining". */
  detail: string;
  cents: number;
  href?: string;
};

/**
 * A ranked list with each row's share of the total drawn as a thin bar, e.g. top
 * items or spending by card. Rows with a link open it.
 */
export function RankedList({ rows, totalCents, label }: { rows: RankedRow[]; totalCents: number; label: string }) {
  return (
    <ol className="flex flex-col" aria-label={label}>
      {rows.map((r) => {
        const share = totalCents > 0 ? Math.round((r.cents / totalCents) * 100) : 0;
        const body = (
          <>
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="flex items-baseline justify-between gap-3">
                <span className="truncate text-[15px] font-medium">{r.label}</span>
                <span className="shrink-0 text-[15px] font-semibold tabular-nums">{formatCents(r.cents)}</span>
              </span>
              <span className="flex items-center justify-between gap-3 text-[12px] text-muted-foreground">
                <span className="truncate">{r.detail}</span>
                <span className="shrink-0 tabular-nums">{share}%</span>
              </span>
              <span className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                <span className="block h-full rounded-full bg-chart-spending" style={{ width: `${Math.max(share, 1)}%` }} />
              </span>
            </span>
            {r.href ? <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" /> : null}
          </>
        );
        return (
          <li key={r.key} className="border-b border-border last:border-0">
            {r.href ? (
              <Link
                href={r.href}
                className="-mx-2 flex items-center gap-2 rounded-xl px-2 py-2.5 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {body}
              </Link>
            ) : (
              <div className="flex items-center gap-2 py-2.5">{body}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
