import { addDays, addMonths, isIsoDate, monthBounds } from "./dates";

export type PeriodKind = "month" | "year" | "all";

export type Period = {
  kind: PeriodKind;
  /** First and last calendar day covered (an all-time period starts at `from`). */
  from: string;
  to: string;
  /** The month the 12-month averages and sparklines lead up to. */
  anchorMonth: string;
  /** Whether this is the period containing today. */
  current: boolean;
  /** The same span a step earlier and a year earlier, for comparisons. */
  previous: { from: string; to: string; label: string } | null;
  yearAgo: { from: string; to: string; label: string } | null;
  /** Neighbouring periods for the arrows, as search params; null at the edge. */
  prevParam: string | null;
  nextParam: string | null;
  /** Calendar months covered, counting a partial current month as one (targets scale by it). */
  months: number;
};

const monthLabel = (iso: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", ...opts });

export function periodTitle(p: Period): string {
  if (p.kind === "month") return monthLabel(p.from, { month: "long", year: "numeric" });
  if (p.kind === "year") return p.from.slice(0, 4);
  return "All time";
}

function monthsBetween(from: string, to: string): number {
  const [fy, fm] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  return (ty - fy) * 12 + (tm - fm) + 1;
}

/**
 * Turns the dashboard's search params into a date range. Anything missing or
 * malformed falls back to the current month; future periods clamp to today's.
 * `firstDate` is the household's earliest entry, which an all-time view starts from.
 */
export function resolvePeriod(
  params: { period?: string; month?: string; year?: string },
  today: string,
  firstDate: string | null,
): Period {
  const thisMonth = monthBounds(today).start;
  const kind: PeriodKind = params.period === "year" || params.period === "all" ? params.period : "month";

  if (kind === "year") {
    const thisYear = Number(today.slice(0, 4));
    const asked = Number(params.year);
    const year = Number.isInteger(asked) && asked >= 1990 && asked <= thisYear ? asked : thisYear;
    const current = year === thisYear;
    const from = `${year}-01-01`;
    // The current year runs to today, and compares with last year up to the same day.
    const to = current ? today : `${year}-12-31`;
    const lastFrom = `${year - 1}-01-01`;
    const lastTo = current ? `${year - 1}${today.slice(4)}`.replace("-02-29", "-02-28") : `${year - 1}-12-31`;
    return {
      kind,
      from,
      to,
      anchorMonth: current ? thisMonth : `${year}-12-01`,
      current,
      previous: { from: lastFrom, to: lastTo, label: current ? `${year - 1} to date` : String(year - 1) },
      yearAgo: null,
      prevParam: `period=year&year=${year - 1}`,
      nextParam: current ? null : `period=year&year=${year + 1}`,
      months: monthsBetween(from, to),
    };
  }

  if (kind === "all") {
    const from = firstDate && firstDate < today ? firstDate : thisMonth;
    return {
      kind,
      from,
      to: today,
      anchorMonth: thisMonth,
      current: true,
      previous: null,
      yearAgo: null,
      prevParam: null,
      nextParam: null,
      months: monthsBetween(from, today),
    };
  }

  const askedDate = params.month && isIsoDate(`${params.month}-01`) ? `${params.month}-01` : thisMonth;
  const month = askedDate > thisMonth ? thisMonth : askedDate;
  const { end } = monthBounds(month);
  const prev = addMonths(month, -1);
  const lastYear = addMonths(month, -12);
  return {
    kind,
    from: month,
    to: end,
    anchorMonth: month,
    current: month === thisMonth,
    previous: { from: prev, to: monthBounds(prev).end, label: monthLabel(prev, { month: "short" }) },
    yearAgo: { from: lastYear, to: monthBounds(lastYear).end, label: monthLabel(lastYear, { month: "short", year: "numeric" }) },
    prevParam: `month=${prev.slice(0, 7)}`,
    nextParam: month === thisMonth ? null : `month=${addMonths(month, 1).slice(0, 7)}`,
    months: 1,
  };
}

/** The 12 full months before `anchorMonth`, which the averages are taken over. */
export function averageWindow(anchorMonth: string): { from: string; to: string } {
  return { from: addMonths(anchorMonth, -12), to: addDays(anchorMonth, -1) };
}

/** "YYYY-MM-01" for each month from `from` to `to`, inclusive. */
export function monthsIn(from: string, to: string): string[] {
  const out: string[] = [];
  for (let m = monthBounds(from).start; m <= to; m = addMonths(m, 1)) out.push(m);
  return out;
}
