"use client";

import { ChevronRight } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { setPaybackStatusAction } from "@/app/actions";
import type { Option } from "@/components/entries/entry-form";
import { EntrySheet } from "@/components/entries/entry-list";
import { Button } from "@/components/ui/button";
import { describeDate } from "@/lib/describe-date";
import { formatCents } from "@/lib/money";
import type { OwedRow } from "@/server/insights";
import type { TransactionRow } from "@/server/transactions";

type Props = {
  rows: OwedRow[];
  /** The entries the paybacks belong to, so each one can be opened. */
  entries: TransactionRow[];
  today: string;
  categories: Option[];
  paymentMethods: Option[];
  tags: Option[];
};

/**
 * Paybacks still expected, grouped by person, each with a one-tap "Paid".
 * Tapping one opens the entry it came from.
 */
export function OwedList({ rows, entries, today, categories, paymentMethods, tags }: Props) {
  const [pending, start] = useTransition();
  const [openId, setOpenId] = useState<string | null>(null);
  const open = entries.find((e) => e.id === openId) ?? null;
  const groups = new Map<string, OwedRow[]>();
  for (const row of rows) {
    const who = row.personName || "Someone";
    groups.set(who, [...(groups.get(who) ?? []), row]);
  }

  const markPaid = (row: OwedRow) =>
    start(async () => {
      const result = await setPaybackStatusAction(row.id, "received");
      if (!result.ok) toast.error(result.formError ?? "Couldn't update that payback.");
      else toast.success(`Marked ${formatCents(row.amountCents)} from ${row.personName || "someone"} as paid`);
    });

  return (
    <section className="frost-card flex flex-[1_1_300px] flex-col gap-3 p-5" aria-labelledby="owed-title">
      <h2 id="owed-title" className="text-[17px] font-semibold">
        Owed to you
      </h2>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nobody owes you anything right now. Add a payback when you log a shared purchase.</p>
      ) : (
        <ul className="flex flex-col gap-4" aria-label="Owed to you">
          {[...groups.entries()].map(([who, items]) => (
            <li key={who}>
              <div className="flex justify-between gap-3 text-[15px]">
                <span className="font-semibold">{who}</span>
                <span className="font-semibold tabular-nums">{formatCents(items.reduce((s, r) => s + r.amountCents, 0))}</span>
              </div>
              <ul className="mt-1 flex flex-col">
                {items.map((r) => (
                  <li key={r.id} className="flex items-center gap-2 py-1 text-[13px]">
                    <button
                      type="button"
                      onClick={() => setOpenId(r.transactionId)}
                      aria-label={`Open ${r.title} from ${describeDate(r.date, today)}, ${formatCents(r.amountCents)} owed by ${who}`}
                      className="-my-1 -ml-2 flex min-w-0 flex-1 items-center gap-2 rounded-lg py-1.5 pl-2 pr-1 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="min-w-0 flex-1 truncate text-muted-foreground">
                        {r.title} · {describeDate(r.date, today)}
                      </span>
                      <span className="tabular-nums">{formatCents(r.amountCents)}</span>
                      <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                    </button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 px-3"
                      disabled={pending}
                      onClick={() => markPaid(r)}
                      aria-label={`Mark ${formatCents(r.amountCents)} from ${who} for ${r.title} as paid`}
                    >
                      Paid
                    </Button>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
      <EntrySheet entry={open} onClose={() => setOpenId(null)} today={today} categories={categories} paymentMethods={paymentMethods} tags={tags} />
    </section>
  );
}
