import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { type Period, type PeriodKind, periodTitle } from "@/lib/periods";

const TABS: { kind: PeriodKind; label: string; params: string | null }[] = [
  { kind: "month", label: "Month", params: null },
  { kind: "year", label: "Year", params: "period=year" },
  { kind: "all", label: "All time", params: "period=all" },
];

const arrow = "grid size-10 shrink-0 place-items-center rounded-full border border-input bg-card sm:size-11";

/**
 * The period title with previous/next arrows, Month / Year / All time tabs, and any
 * extra controls. `href` turns a period's query (null for this month) into a link.
 */
export function PeriodHeader({
  period,
  href,
  eyebrow,
  titleAs: Title = "h1",
  children,
}: {
  period: Period;
  href: (periodParams: string | null) => string;
  /** A small line above the title, like a back link. */
  eyebrow?: ReactNode;
  /** h2 when the page's own heading sits in the eyebrow (a category page). */
  titleAs?: "h1" | "h2";
  children?: ReactNode;
}) {
  const title = periodTitle(period);
  return (
    <div className="flex flex-col gap-3">
      {eyebrow}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-1 basis-full items-center gap-2 sm:basis-auto">
          {period.prevParam ? (
            <Link href={href(period.prevParam)} aria-label={period.kind === "year" ? "Previous year" : "Previous month"} className={`${arrow} text-foreground hover:bg-muted`}>
              <ChevronLeft className="size-[18px]" aria-hidden="true" />
            </Link>
          ) : null}
          <Title className="truncate whitespace-nowrap text-[22px] font-bold tracking-tight sm:text-[30px]">{title}</Title>
          {period.kind === "all" ? null : period.nextParam ? (
            <Link href={href(period.nextParam)} aria-label={period.kind === "year" ? "Next year" : "Next month"} className={`${arrow} text-foreground hover:bg-muted`}>
              <ChevronRight className="size-[18px]" aria-hidden="true" />
            </Link>
          ) : (
            <span aria-hidden="true" className={`${arrow} text-muted-foreground/50`}>
              <ChevronRight className="size-[18px]" />
            </span>
          )}
          {period.current || period.kind === "all" ? null : (
            <Link
              href={href(period.kind === "year" ? "period=year" : null)}
              className="ml-1 hidden whitespace-nowrap text-sm font-medium text-primary-strong hover:underline md:inline"
            >
              Back to {period.kind === "year" ? "this year" : "this month"}
            </Link>
          )}
        </div>
        <nav aria-label="Period" className="flex rounded-full bg-muted p-1">
          {TABS.map((t) => (
            <Link
              key={t.kind}
              href={href(t.params)}
              aria-current={period.kind === t.kind ? "page" : undefined}
              className="flex h-9 items-center rounded-full px-4 text-sm font-medium text-muted-foreground aria-[current=page]:seg-thumb aria-[current=page]:font-semibold aria-[current=page]:text-foreground"
            >
              {t.label}
            </Link>
          ))}
        </nav>
        {children}
      </div>
    </div>
  );
}
