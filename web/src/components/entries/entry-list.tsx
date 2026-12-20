"use client";

import { ChevronRight, StickyNote, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { deleteTransactionAction, restoreTransactionAction } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { describeDate } from "@/components/ui/date-picker";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { formatCents } from "@/lib/money";
import type { TransactionRow } from "@/server/transactions";
import { EntryForm, type Option } from "./entry-form";

type Props = {
  rows: TransactionRow[];
  today: string;
  categories: Option[];
  paymentMethods: Option[];
  label: string;
  /** Group rows under a heading per day. */
  groupByDay?: boolean;
};

/**
 * A list of entries. Tapping one opens it in a sheet to edit or delete; a delete
 * can be undone from the toast for a little while.
 */
export function EntryList({ rows, today, categories, paymentMethods, label, groupByDay = false }: Props) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [deleting, startDelete] = useTransition();
  const open = rows.find((r) => r.id === openId) ?? null;

  if (rows.length === 0) return <p className="text-sm text-muted-foreground">No entries yet. Add your first one.</p>;

  const remove = (row: TransactionRow) =>
    startDelete(async () => {
      const result = await deleteTransactionAction(row.id);
      if (!result.ok) {
        toast.error(result.formError ?? "Couldn't delete that entry.");
        return;
      }
      setOpenId(null);
      toast(`Deleted “${row.title}”`, {
        duration: 8000,
        action: {
          label: "Undo",
          onClick: async () => {
            const restored = await restoreTransactionAction(result.data.undoToken);
            if (restored.ok) toast.success(`Restored “${row.title}”`);
            else toast.error(restored.formError ?? "Couldn't undo that.");
          },
        },
      });
    });

  const groups = groupByDay ? groupRows(rows) : [{ date: null, rows }];

  return (
    <>
      <div className="space-y-4">
        {groups.map((group) => (
          <section key={group.date ?? "all"} aria-label={group.date ? describeDate(group.date, today) : undefined}>
            {group.date ? (
              <h3 className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-10 -mx-1 bg-card/95 px-1 py-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {describeDate(group.date, today)}
              </h3>
            ) : null}
            <ul className="divide-y" aria-label={group.date ? undefined : label}>
              {group.rows.map((row) => (
                <li key={row.id}>
                  <EntryRow row={row} today={today} showDate={!groupByDay} onOpen={() => setOpenId(row.id)} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <Sheet open={!!open} onOpenChange={(next) => !next && setOpenId(null)}>
        {open ? (
          <SheetContent title="Edit entry" description={`Logged for ${describeDate(open.date, today)}`}>
            <EntryForm key={open.id} entry={open} today={today} categories={categories} paymentMethods={paymentMethods} onSaved={() => setOpenId(null)} />
            <Button variant="ghost" className="w-full text-destructive hover:bg-destructive/10" disabled={deleting} onClick={() => remove(open)}>
              <Trash2 className="size-4" aria-hidden="true" />
              {deleting ? "Deleting…" : "Delete entry"}
            </Button>
          </SheetContent>
        ) : null}
      </Sheet>
    </>
  );
}

function EntryRow({ row, today, showDate, onOpen }: { row: TransactionRow; today: string; showDate: boolean; onOpen: () => void }) {
  const income = row.type === "income";
  const net = row.amountCents - row.reimbursedCents;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${row.title}, ${income ? "income" : "expense"} ${formatCents(row.amountCents)}. Open to edit`}
      className="-mx-2 flex w-[calc(100%+1rem)] items-start gap-3 rounded-lg px-2 py-3 text-left hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{row.title}</p>
        <p className="truncate text-xs text-muted-foreground">
          {showDate ? `${describeDate(row.date, today)} · ` : ""}
          {row.categoryName}
          {row.paymentMethodName ? ` · ${row.paymentMethodName}` : ""}
        </p>
        {row.notes ? (
          <p className="mt-1 flex items-start gap-1 text-xs text-muted-foreground">
            <StickyNote className="mt-px size-3 shrink-0" aria-hidden="true" />
            <span className="line-clamp-2">{row.notes}</span>
          </p>
        ) : null}
      </div>
      <div className="text-right">
        <p className={`font-medium tabular-nums ${income ? "text-income" : ""}`}>
          {income ? "+" : "−"}
          {formatCents(row.amountCents)}
        </p>
        {row.reimbursedCents > 0 && !income ? (
          <p className="text-xs text-muted-foreground tabular-nums">{formatCents(net)} after paybacks</p>
        ) : null}
      </div>
      <ChevronRight className="mt-0.5 size-4 shrink-0 self-center text-muted-foreground" aria-hidden="true" />
    </button>
  );
}

function groupRows(rows: TransactionRow[]) {
  const groups: { date: string; rows: TransactionRow[] }[] = [];
  for (const row of rows) {
    const last = groups.at(-1);
    if (last?.date === row.date) last.rows.push(row);
    else groups.push({ date: row.date, rows: [row] });
  }
  return groups;
}
