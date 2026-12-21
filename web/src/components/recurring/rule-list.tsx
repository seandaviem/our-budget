"use client";

import { ChevronRight, Pause, Play, Plus, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { deleteRecurringRuleAction, setRecurringActiveAction } from "@/app/actions";
import type { Option } from "@/components/entries/entry-form";
import { Button } from "@/components/ui/button";
import { describeDate } from "@/components/ui/date-picker";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { formatCents } from "@/lib/money";
import { describeCadence } from "@/lib/recurring";
import type { RecurringRuleRow } from "@/server/recurring";
import { RuleForm } from "./rule-form";

type Props = { rules: RecurringRuleRow[]; today: string; categories: Option[]; paymentMethods: Option[] };

function status(rule: RecurringRuleRow, today: string) {
  if (rule.endDate && rule.nextDueDate > rule.endDate) return "Ended";
  if (!rule.active) return "Paused";
  if (rule.nextDueDate <= today) return `Due ${describeDate(rule.nextDueDate, today)}`;
  return `Next ${describeDate(rule.nextDueDate, today)}`;
}

/** Every recurring item, with a sheet to add one or change, pause or delete it. */
export function RuleList({ rules, today, categories, paymentMethods }: Props) {
  const [openId, setOpenId] = useState<string | "new" | null>(null);
  const [pending, start] = useTransition();
  const open = openId === "new" ? null : (rules.find((r) => r.id === openId) ?? null);

  const run = (work: () => Promise<{ ok: boolean; formError?: string }>, done: string) =>
    start(async () => {
      const result = await work();
      if (!result.ok) toast.error(result.formError ?? "Something went wrong.");
      else {
        toast.success(done);
        setOpenId(null);
      }
    });

  const ended = (r: RecurringRuleRow) => !!r.endDate && r.nextDueDate > r.endDate;

  return (
    <>
      {rules.length === 0 ? (
        <p className="py-4 text-center text-sm text-muted-foreground">
          Nothing set up yet. Add bills and paychecks that repeat, and they&apos;ll show up here to log when they come due.
        </p>
      ) : (
        <ul className="divide-y divide-border" aria-label="All recurring items">
          {rules.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => setOpenId(r.id)}
                aria-label={`${r.title}, ${formatCents(r.amountCents)}, ${describeCadence(r.cadence, r.interval).toLowerCase()}. Open to edit`}
                className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-xl px-2 py-3 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="min-w-0 flex-1">
                  <p className={`truncate text-[15px] font-semibold ${r.active ? "" : "text-muted-foreground"}`}>{r.title}</p>
                  <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
                    {describeCadence(r.cadence, r.interval)} · {status(r, today)}
                  </p>
                </div>
                <p className={`text-[15px] font-semibold tabular-nums ${r.type === "income" ? "text-income" : ""}`}>
                  {r.type === "income" ? "+" : ""}
                  {formatCents(r.amountCents)}
                </p>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Button variant="secondary" className="mt-3 w-full" onClick={() => setOpenId("new")}>
        <Plus className="size-4" aria-hidden="true" />
        New recurring item
      </Button>

      <Sheet open={openId !== null} onOpenChange={(next) => !next && setOpenId(null)}>
        {openId === "new" ? (
          <SheetContent title="New recurring item" description="It shows up to log on each due date.">
            <RuleForm today={today} categories={categories} paymentMethods={paymentMethods} onDone={() => setOpenId(null)} />
          </SheetContent>
        ) : open ? (
          <SheetContent title="Edit recurring item" description={`${describeCadence(open.cadence, open.interval)} · ${status(open, today)}`}>
            <RuleForm key={open.id} rule={open} today={today} categories={categories} paymentMethods={paymentMethods} onDone={() => setOpenId(null)} />
            <div className="mt-3 flex flex-col gap-1">
              {ended(open) ? null : (
                <Button
                  variant="ghost"
                  className="w-full"
                  disabled={pending}
                  onClick={() => run(() => setRecurringActiveAction(open.id, !open.active), open.active ? `Paused ${open.title}` : `Resumed ${open.title}`)}
                >
                  {open.active ? <Pause className="size-4" aria-hidden="true" /> : <Play className="size-4" aria-hidden="true" />}
                  {open.active ? "Pause" : "Resume"}
                </Button>
              )}
              <Button
                variant="ghost"
                className="w-full text-destructive hover:bg-destructive/10"
                disabled={pending}
                onClick={() => run(() => deleteRecurringRuleAction(open.id), `Deleted ${open.title}`)}
              >
                <Trash2 className="size-4" aria-hidden="true" />
                Delete recurring item
              </Button>
              <p className="text-center text-xs text-muted-foreground">Deleting keeps the entries it already logged.</p>
            </div>
          </SheetContent>
        ) : null}
      </Sheet>
    </>
  );
}
