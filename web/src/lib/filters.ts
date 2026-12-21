import { addMonths, isIsoDate, monthBounds } from "./dates";

/** What Activity (and its CSV export) can narrow entries down by. */
export type EntryFilters = {
  /** Words to look for in the title or notes. */
  q?: string;
  type?: "income" | "expense";
  categoryId?: string;
  paymentMethodId?: string;
  tagId?: string;
  from?: string;
  to?: string;
  /** Only entries someone still owes you for. */
  owed?: boolean;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Raw = Record<string, string | string[] | undefined> | URLSearchParams;

function read(raw: Raw, key: string): string | undefined {
  const v = raw instanceof URLSearchParams ? raw.get(key) : raw[key];
  const one = Array.isArray(v) ? v[0] : v;
  return one == null ? undefined : one.trim() || undefined;
}

/** Reads filters from a URL's query, dropping anything that isn't valid. */
export function parseFilters(raw: Raw): EntryFilters {
  const out: EntryFilters = {};
  const q = read(raw, "q");
  if (q) out.q = q.slice(0, 100);
  const type = read(raw, "type");
  if (type === "income" || type === "expense") out.type = type;
  const uuid = (key: string) => {
    const v = read(raw, key);
    return v && UUID.test(v) ? v : undefined;
  };
  const categoryId = uuid("category");
  if (categoryId) out.categoryId = categoryId;
  const paymentMethodId = uuid("card");
  if (paymentMethodId) out.paymentMethodId = paymentMethodId;
  const tagId = uuid("tag");
  if (tagId) out.tagId = tagId;
  const from = read(raw, "from");
  if (from && isIsoDate(from)) out.from = from;
  const to = read(raw, "to");
  if (to && isIsoDate(to)) out.to = to;
  if (out.from && out.to && out.from > out.to) [out.from, out.to] = [out.to, out.from];
  if (read(raw, "owed") === "1") out.owed = true;
  return out;
}

/** The query string for a set of filters, in a stable order ("" when there are none). */
export function filtersToQuery(f: EntryFilters): string {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.type) p.set("type", f.type);
  if (f.categoryId) p.set("category", f.categoryId);
  if (f.paymentMethodId) p.set("card", f.paymentMethodId);
  if (f.tagId) p.set("tag", f.tagId);
  if (f.from) p.set("from", f.from);
  if (f.to) p.set("to", f.to);
  if (f.owed) p.set("owed", "1");
  const s = p.toString();
  return s ? `?${s}` : "";
}

export function hasFilters(f: EntryFilters): boolean {
  return Object.values(f).some(Boolean);
}

export type DatePreset = { key: string; label: string; from: string; to: string };

/** Quick date ranges for the filter sheet. */
export function datePresets(today: string): DatePreset[] {
  const range = (d: string) => {
    const b = monthBounds(d);
    return { from: b.start, to: b.end };
  };
  const thisMonth = range(today);
  const lastMonth = range(addMonths(today, -1));
  const year = today.slice(0, 4);
  return [
    { key: "this-month", label: "This month", ...thisMonth },
    { key: "last-month", label: "Last month", ...lastMonth },
    { key: "last-90", label: "Last 3 months", from: range(addMonths(today, -2)).from, to: thisMonth.to },
    { key: "this-year", label: "This year", from: `${year}-01-01`, to: `${year}-12-31` },
    { key: "last-year", label: "Last year", from: `${Number(year) - 1}-01-01`, to: `${Number(year) - 1}-12-31` },
  ];
}
