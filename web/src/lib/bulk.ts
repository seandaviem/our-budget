import { isIsoDate } from "./dates";

/** The grid's columns, in order. A paste fills columns from where it lands, left to right. */
export const BULK_COLUMNS = ["date", "title", "amount", "type", "categoryId", "paymentMethodId", "notes"] as const;
export type BulkColumn = (typeof BULK_COLUMNS)[number];

export type BulkRow = {
  key: string;
  date: string;
  title: string;
  amount: string;
  type: "expense" | "income";
  categoryId: string;
  paymentMethodId: string;
  notes: string;
};

/** Spreadsheet text (tabs between cells, a line per row) to a grid of cells. */
export function splitPasted(text: string): string[][] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  while (lines.length && lines.at(-1)!.trim() === "") lines.pop();
  return lines.map((line) => line.split("\t").map((c) => c.trim()));
}

/** "2026-03-04", "3/4/2026", "3/4/26" or "3/4" (this year) to YYYY-MM-DD, or null. */
export function parseLooseDate(value: string, today: string): string | null {
  const v = value.trim();
  if (isIsoDate(v)) return v;
  const m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?$/.exec(v);
  if (!m) return null;
  const year = m[3] ? (m[3].length === 2 ? `20${m[3]}` : m[3]) : today.slice(0, 4);
  const iso = `${year}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  return isIsoDate(iso) ? iso : null;
}

/** Finds an option by name, ignoring case and extra spaces. */
export function matchOption(value: string, options: { id: string; name: string }[]): string | null {
  const v = value.trim().toLowerCase().replace(/\s+/g, " ");
  if (!v) return null;
  return options.find((o) => o.name.toLowerCase() === v)?.id ?? options.find((o) => o.name.toLowerCase().startsWith(v))?.id ?? null;
}

/** Reads one pasted cell into a row field. Unknown categories or cards are left as they were. */
export function applyCell(
  row: BulkRow,
  column: BulkColumn,
  raw: string,
  ctx: { today: string; categories: { id: string; name: string }[]; paymentMethods: { id: string; name: string }[] },
): BulkRow {
  switch (column) {
    case "date":
      return { ...row, date: parseLooseDate(raw, ctx.today) ?? row.date };
    case "amount": {
      const negative = /^\s*[-(]/.test(raw);
      const clean = raw.replace(/[()\-\s]/g, "");
      return { ...row, amount: clean, ...(negative ? { type: "expense" as const } : {}) };
    }
    case "type": {
      const v = raw.trim().toLowerCase();
      if (["income", "in", "credit", "deposit"].includes(v)) return { ...row, type: "income" };
      if (["expense", "out", "debit", "spending"].includes(v)) return { ...row, type: "expense" };
      return row;
    }
    case "categoryId":
      return { ...row, categoryId: matchOption(raw, ctx.categories) ?? row.categoryId };
    case "paymentMethodId":
      return { ...row, paymentMethodId: matchOption(raw, ctx.paymentMethods) ?? row.paymentMethodId };
    default:
      return { ...row, [column]: raw };
  }
}

/** A row nobody has typed in yet (dates and defaults don't count). */
export function isBlankRow(row: BulkRow): boolean {
  return !row.title.trim() && !row.amount.trim() && !row.notes.trim();
}
