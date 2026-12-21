import type { FlowPoint } from "@/components/dashboard/cash-flow-chart";
import { monthBounds } from "./dates";
import type { Period } from "./periods";

const label = (iso: string, opts: Intl.DateTimeFormatOptions) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", ...opts });

/** Chart points from cash-flow buckets ("2026-03" or "2026"), marking the one being viewed. */
export function toFlowPoints(
  flow: { key: string; incomeCents: number; expenseCents: number }[],
  grain: "month" | "year",
  period: Period,
  today: string,
): FlowPoint[] {
  const thisMonth = monthBounds(today).start;
  return flow.map((p) => {
    const iso = grain === "month" ? `${p.key}-01` : `${p.key}-01-01`;
    return {
      ...p,
      label: grain === "month" ? label(iso, { month: "long", year: "numeric" }) : p.key,
      short: grain === "month" ? label(iso, { month: "narrow" }) : `’${p.key.slice(2)}`,
      current: grain === "month" ? iso === (period.kind === "month" ? period.anchorMonth : thisMonth) : p.key === today.slice(0, 4),
    };
  });
}
