"use client";

import { ChevronRight, Repeat2, StickyNote, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { deletePaybackAction, deleteTransactionAction, restoreTransactionAction, setPaybackStatusAction } from "@/app/actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { describeDate } from "@/components/ui/date-picker";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { formatCents } from "@/lib/money";
import type { PaybackRow, TransactionRow } from "@/server/transactions";
import { EntryForm, type Option } from "./entry-form";

type Props = {
  rows: TransactionRow[];
  today: string;
  categories: Option[];
  paymentMethods: Option[];
  tags: Option[];
  label: string;
  /** Group rows under a heading per day. */
  groupByDay?: boolean;
};

/**
 * A list of entries. Tapping one opens it in a sheet to edit or delete; a delete
 * can be undone from the toast for a little while.
 */
export function EntryList({ rows, today, categories, paymentMethods, tags, label, groupByDay = false }: Props) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = rows.find((r) => r.id === openId) ?? null;

  if (rows.length === 0) return <p className="py-6 text-center text-sm text-muted-foreground">No entries yet. Tap Add entry to log your first one.</p>;

  const groups = groupByDay ? groupRows(rows) : [{ date: null, rows }];

  return (
    <>
      <div className="space-y-4">
        {groups.map((group) => (
          <section key={group.date ?? "all"} aria-label={group.date ? describeDate(group.date, today) : undefined}>
            {group.date ? (
              <h2 className="px-1 pb-1 pt-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {describeDate(group.date, today)}
              </h2>
            ) : null}
            <ul className="divide-y divide-border" aria-label={group.date ? undefined : label}>
              {group.rows.map((row) => (
                <li key={row.id}>
                  <EntryRow row={row} today={today} showDate={!groupByDay} onOpen={() => setOpenId(row.id)} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <EntrySheet entry={open} onClose={() => setOpenId(null)} today={today} categories={categories} paymentMethods={paymentMethods} tags={tags} />
    </>
  );
}

type SheetProps = Omit<Props, "rows" | "label" | "groupByDay"> & { entry: TransactionRow | null; onClose: () => void };

/**
 * One entry in a sheet: edit it, see and settle who owes you for it, log it
 * again, or delete it (undoable from the toast for a little while).
 */
export function EntrySheet({ entry: open, onClose, today, categories, paymentMethods, tags }: SheetProps) {
  const [deleting, startDelete] = useTransition();

  const remove = (row: TransactionRow) =>
    startDelete(async () => {
      const result = await deleteTransactionAction(row.id);
      if (!result.ok) {
        toast.error(result.formError ?? "Couldn't delete that entry.");
        return;
      }
      onClose();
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

  return (
    <Sheet open={!!open} onOpenChange={(next) => !next && onClose()}>
      {open ? (
        <SheetContent title="Edit entry" description={`Logged for ${describeDate(open.date, today)}`}>
          {open.splitGroupId ? (
            <p className="mb-3 rounded-xl bg-muted px-3 py-2 text-[13px] text-muted-foreground">
              This is one part of a split purchase. Changes here only affect this part.
            </p>
          ) : null}
          <EntryForm key={open.id} entry={open} today={today} categories={categories} paymentMethods={paymentMethods} tags={tags} onDone={onClose} />
          {open.paybacks.length > 0 ? <PaybackList paybacks={open.paybacks} /> : null}
          <Link href={`/add?from=${open.id}`} onClick={onClose} className={buttonVariants({ variant: "secondary", className: "mt-3 w-full" })}>
            <Repeat2 className="size-4" aria-hidden="true" />
            Log again
          </Link>
          <Button variant="ghost" className="w-full text-destructive hover:bg-destructive/10" disabled={deleting} onClick={() => remove(open)}>
            <Trash2 className="size-4" aria-hidden="true" />
            {deleting ? "Deleting…" : "Delete entry"}
          </Button>
        </SheetContent>
      ) : null}
    </Sheet>
  );
}

function EntryRow({ row, today, showDate, onOpen }: { row: TransactionRow; today: string; showDate: boolean; onOpen: () => void }) {
  const income = row.type === "income";
  const net = row.amountCents - row.reimbursedCents;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="-mx-2 flex w-[calc(100%+1rem)] items-start gap-3 rounded-xl px-2 py-3 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-semibold">
          {row.title}
          <span className="sr-only">,</span>
        </p>
        <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
          {showDate ? `${describeDate(row.date, today)} · ` : ""}
          {row.categoryName}
          {row.paymentMethodName ? ` · ${row.paymentMethodName}` : ""}
        </p>
        {row.splitGroupId ? (
          <span className="mt-1 inline-block rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">Split</span>
        ) : null}
        {row.notes ? (
          <p className="mt-1 flex items-start gap-1.5 text-[13px] text-muted-foreground">
            <StickyNote className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span className="line-clamp-2">{row.notes}</span>
          </p>
        ) : null}
      </div>
      <div className="text-right">
        <span className="sr-only">, {income ? "income" : "expense"} </span>
        <p className={`text-[15px] font-semibold tabular-nums ${income ? "text-income" : ""}`}>
          {income ? "+" : "−"}
          {formatCents(row.amountCents)}
        </p>
        {row.reimbursedCents > 0 && !income ? (
          <p className="text-xs text-muted-foreground tabular-nums">{formatCents(net)} after paybacks</p>
        ) : null}
        {row.expectedCents > 0 && !income ? (
          <p className="text-xs font-medium text-warn-fg tabular-nums">{formatCents(row.expectedCents)} expected back</p>
        ) : null}
      </div>
      <ChevronRight className="mt-0.5 size-4 shrink-0 self-center text-muted-foreground" aria-hidden="true" />
    </button>
  );
}

/** Who owes you for this entry, with a way to mark each one paid or remove it. */
function PaybackList({ paybacks }: { paybacks: PaybackRow[] }) {
  const [pending, start] = useTransition();
  const run = (work: () => Promise<{ ok: boolean; formError?: string }>, fallback: string) =>
    start(async () => {
      const result = await work();
      if (!result.ok) toast.error(result.formError ?? fallback);
    });
  return (
    <section aria-label="Paybacks" className="mt-4 rounded-2xl border border-border p-3">
      <h3 className="px-1 pb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Paying you back</h3>
      <ul className="divide-y divide-border">
        {paybacks.map((p) => {
          const received = p.status === "received";
          const who = p.personName || "Someone";
          return (
            <li key={p.id} className="flex items-center gap-2 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-medium">
                  {formatCents(p.amountCents)} from {who}
                </p>
                <p className={`text-xs ${received ? "text-income" : "text-warn-fg"}`}>{received ? "Paid back" : "Still owed"}</p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() => run(() => setPaybackStatusAction(p.id, received ? "expected" : "received"), "Couldn't update that payback.")}
              >
                {received ? "Mark owed" : "Mark paid"}
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label={`Remove ${formatCents(p.amountCents)} from ${who}`}
                disabled={pending}
                onClick={() => run(() => deletePaybackAction(p.id), "Couldn't remove that payback.")}
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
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
