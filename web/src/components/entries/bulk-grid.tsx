"use client";

import { Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ClipboardEvent, type KeyboardEvent, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { createTransactionsAction } from "@/app/actions";
import type { Option } from "@/components/entries/entry-form";
import { Button } from "@/components/ui/button";
import { applyCell, BULK_COLUMNS, type BulkColumn, type BulkRow, isBlankRow, splitPasted } from "@/lib/bulk";
import { formatCents, parseAmountToCents } from "@/lib/money";
import { cn } from "@/lib/utils";

type Props = {
  today: string;
  categories: Option[];
  paymentMethods: Option[];
  defaultPaymentMethodId: string | null;
};

const HEADERS: Record<BulkColumn, string> = {
  date: "Date",
  title: "Title",
  amount: "Amount",
  type: "Type",
  categoryId: "Category",
  paymentMethodId: "Card",
  notes: "Notes",
};

const cell =
  "h-10 w-full min-w-0 rounded-lg border border-input/70 bg-card/70 px-2.5 text-[14px] hover:border-input focus:border-ring focus:bg-card focus:outline-none aria-invalid:border-destructive aria-invalid:bg-destructive/5";

/**
 * A spreadsheet-style grid for logging many entries at once, say from a statement.
 * Paste cells copied from a spreadsheet straight in; Enter moves down a row.
 */
export function BulkGrid({ today, categories, paymentMethods, defaultPaymentMethodId }: Props) {
  const router = useRouter();
  const blank = (from?: BulkRow): BulkRow => ({
    key: crypto.randomUUID(),
    date: from?.date ?? today,
    title: "",
    amount: "",
    type: "expense",
    categoryId: "",
    paymentMethodId: from?.paymentMethodId ?? defaultPaymentMethodId ?? "",
    notes: "",
  });
  const [rows, setRows] = useState<BulkRow[]>(() => Array.from({ length: 5 }, () => blank()));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const table = useRef<HTMLTableElement>(null);

  const filled = rows.filter((r) => !isBlankRow(r));
  const sum = (type: BulkRow["type"]) => filled.filter((r) => r.type === type).reduce((s, r) => s + (parseAmountToCents(r.amount) ?? 0), 0);
  const spent = sum("expense");
  const income = sum("income");

  const update = (key: string, patch: Partial<BulkRow>) => {
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
    setErrors((e) => {
      const next = { ...e };
      for (const field of Object.keys(patch)) delete next[`${key}.${field}`];
      return next;
    });
  };

  const focusCell = (rowIndex: number, column: BulkColumn) =>
    requestAnimationFrame(() => table.current?.querySelector<HTMLElement>(`[data-cell="${rowIndex}:${column}"]`)?.focus());

  const onKeyDown = (e: KeyboardEvent<HTMLElement>, rowIndex: number, column: BulkColumn) => {
    const down = e.key === "ArrowDown" || (e.key === "Enter" && !(e.target instanceof HTMLSelectElement));
    if (down && !e.shiftKey) {
      if (e.key === "ArrowDown" && e.target instanceof HTMLSelectElement) return;
      e.preventDefault();
      if (rowIndex === rows.length - 1) setRows((rs) => [...rs, blank(rs.at(-1))]);
      focusCell(rowIndex + 1, column);
    } else if (e.key === "ArrowUp" && !(e.target instanceof HTMLSelectElement) && rowIndex > 0) {
      e.preventDefault();
      focusCell(rowIndex - 1, column);
    }
  };

  const onPaste = (e: ClipboardEvent<HTMLElement>, rowIndex: number, column: BulkColumn) => {
    const grid = splitPasted(e.clipboardData.getData("text/plain"));
    if (grid.length <= 1 && (grid[0]?.length ?? 0) <= 1) return; // a single value: let the field take it
    e.preventDefault();
    const startCol = BULK_COLUMNS.indexOf(column);
    setRows((rs) => {
      const next = [...rs];
      grid.forEach((cells, i) => {
        const at = rowIndex + i;
        let row = next[at] ?? blank(next[at - 1]);
        cells.forEach((raw, j) => {
          const col = BULK_COLUMNS[startCol + j];
          if (col) row = applyCell(row, col, raw, { today, categories, paymentMethods });
        });
        next[at] = row;
      });
      return next;
    });
    toast.success(`Pasted ${grid.length} ${grid.length === 1 ? "row" : "rows"}. Check the categories before saving.`);
  };

  const save = () => {
    setFormError(null);
    const payload = filled.map((r) => ({
      type: r.type,
      date: r.date,
      title: r.title,
      notes: r.notes,
      amount: r.amount,
      categoryId: r.categoryId,
      paymentMethodId: r.paymentMethodId,
    }));
    start(async () => {
      const result = await createTransactionsAction(payload);
      if (result.ok) {
        toast.success(`Saved ${result.data.count} ${result.data.count === 1 ? "entry" : "entries"}`);
        setRows(Array.from({ length: 5 }, () => blank()));
        setErrors({});
        router.push("/activity");
        return;
      }
      const next: Record<string, string> = {};
      for (const [path, messages] of Object.entries(result.fieldErrors ?? {})) {
        const [index, field] = path.split(".");
        const row = filled[Number(index)];
        if (row && field) next[`${row.key}.${field}`] = messages[0];
        else setFormError(messages[0]);
      }
      setErrors(next);
      if (result.formError) setFormError(result.formError);
      else if (Object.keys(next).length) setFormError(`Fix the ${Object.keys(next).length === 1 ? "highlighted cell" : "highlighted cells"}, then save again.`);
    });
  };

  const err = (row: BulkRow, field: string) => errors[`${row.key}.${field}`];
  const input = (row: BulkRow, i: number, column: BulkColumn) => ({
    "data-cell": `${i}:${column}`,
    "aria-label": `${HEADERS[column]}, row ${i + 1}`,
    "aria-invalid": err(row, column === "amount" ? "amount" : column) ? true : undefined,
    title: err(row, column),
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => onKeyDown(e, i, column),
    onPaste: (e: ClipboardEvent<HTMLElement>) => onPaste(e, i, column),
  });

  return (
    <div className="space-y-4">
      <div className="frost-card overflow-x-auto p-2">
        <table ref={table} className="w-full min-w-[900px] border-separate border-spacing-0 text-left" aria-label="New entries">
          <thead>
            <tr className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <th className="w-8 px-1 py-2 text-center font-semibold">#</th>
              <th className="w-[150px] px-2.5 py-2 font-semibold">Date</th>
              <th className="px-2.5 py-2 font-semibold">Title</th>
              <th className="w-[120px] px-2.5 py-2 font-semibold">Amount</th>
              <th className="w-[115px] px-2.5 py-2 font-semibold">Type</th>
              <th className="w-[160px] px-2.5 py-2 font-semibold">Category</th>
              <th className="w-[140px] px-2.5 py-2 font-semibold">Card</th>
              <th className="px-2.5 py-2 font-semibold">Notes</th>
              <th className="w-10">
                <span className="sr-only">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={row.key} className="align-top [&>td]:border-t [&>td]:border-border [&>td]:p-1">
                <td className="pt-3 text-center text-xs tabular-nums text-muted-foreground">{i + 1}</td>
                <td>
                  <input type="date" className={cell} value={row.date} onChange={(e) => update(row.key, { date: e.target.value })} {...input(row, i, "date")} />
                </td>
                <td>
                  <input className={cell} value={row.title} onChange={(e) => update(row.key, { title: e.target.value })} maxLength={120} {...input(row, i, "title")} />
                </td>
                <td>
                  <input
                    className={cn(cell, "text-right tabular-nums")}
                    inputMode="decimal"
                    placeholder="0.00"
                    value={row.amount}
                    onChange={(e) => update(row.key, { amount: e.target.value })}
                    {...input(row, i, "amount")}
                  />
                </td>
                <td>
                  <select className={cell} value={row.type} onChange={(e) => update(row.key, { type: e.target.value as BulkRow["type"] })} {...input(row, i, "type")}>
                    <option value="expense">Expense</option>
                    <option value="income">Income</option>
                  </select>
                </td>
                <td>
                  <select className={cell} value={row.categoryId} onChange={(e) => update(row.key, { categoryId: e.target.value })} {...input(row, i, "categoryId")}>
                    <option value="">Pick one</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <select className={cell} value={row.paymentMethodId} onChange={(e) => update(row.key, { paymentMethodId: e.target.value })} {...input(row, i, "paymentMethodId")}>
                    <option value="">None</option>
                    {paymentMethods.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <input className={cell} value={row.notes} onChange={(e) => update(row.key, { notes: e.target.value })} maxLength={2000} {...input(row, i, "notes")} />
                </td>
                <td>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-10 text-muted-foreground"
                    aria-label={`Remove row ${i + 1}`}
                    disabled={rows.length === 1}
                    onClick={() => setRows((rs) => rs.filter((r) => r.key !== row.key))}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <Button type="button" variant="ghost" size="sm" className="m-1 gap-1.5" onClick={() => setRows((rs) => [...rs, blank(rs.at(-1))])}>
          <Plus className="size-4" aria-hidden="true" />
          Add row
        </Button>
      </div>

      {formError ? (
        <p className="text-sm text-destructive" role="alert">
          {formError}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground" role="status">
          {filled.length
            ? [
                `${filled.length} ${filled.length === 1 ? "entry" : "entries"}`,
                spent ? `${formatCents(spent)} spent` : null,
                income ? `${formatCents(income)} income` : null,
              ]
                .filter(Boolean)
                .join(" · ")
            : "Type or paste entries above. Empty rows are skipped."}
        </p>
        <Button type="button" onClick={save} disabled={pending || filled.length === 0} className="min-w-40">
          {pending ? "Saving…" : filled.length > 1 ? `Save ${filled.length} entries` : "Save entry"}
        </Button>
      </div>
    </div>
  );
}
