"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { logRecurringAction, skipRecurringAction } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { describeDate } from "@/components/ui/date-picker";
import { MoneyInput } from "@/components/ui/money-input";
import { centsToField } from "@/lib/amount-input";
import { formatCents, parseAmountToCents } from "@/lib/money";
import type { RecurringRuleRow } from "@/server/recurring";

/** The "Ready to log" list: check each amount, then log or skip it, or log them all. */
export function DueReview({ rules, today }: { rules: RecurringRuleRow[]; today: string }) {
  // Amounts typed on this screen, keyed by rule and due date so a new occurrence starts fresh.
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const key = (r: RecurringRuleRow) => `${r.id}:${r.nextDueDate}`;
  const amountOf = (r: RecurringRuleRow) => amounts[key(r)] ?? centsToField(r.amountCents);
  const total = rules.reduce((sum, r) => sum + (parseAmountToCents(amountOf(r)) ?? 0), 0);

  const log = (list: RecurringRuleRow[]) =>
    start(async () => {
      const result = await logRecurringAction(list.map((r) => ({ id: r.id, dueDate: r.nextDueDate, amount: amountOf(r) })));
      if (!result.ok) toast.error(result.formError ?? "Couldn't log that.");
      else if (list.length === 1) toast.success(`Logged ${list[0].title}`);
      else toast.success(`Logged ${result.data.logged} items`);
    });

  const skip = (r: RecurringRuleRow) =>
    start(async () => {
      const result = await skipRecurringAction(r.id, r.nextDueDate);
      if (!result.ok) toast.error(result.formError ?? "Couldn't skip that.");
      else toast(`Skipped ${r.title} for ${describeDate(r.nextDueDate, today)}`);
    });

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-3" aria-label="Ready to log">
        {rules.map((r) => {
          const invalid = !parseAmountToCents(amountOf(r));
          return (
            <li key={key(r)} className="frost-card p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-base font-semibold">{r.title}</p>
                  <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
                    {r.categoryName}
                    {r.paymentMethodName ? ` · ${r.paymentMethodName}` : ""}
                    {r.type === "income" ? " · Income" : ""}
                  </p>
                  <p className="mt-0.5 text-[13px] text-muted-foreground">Due {describeDate(r.nextDueDate, today)}</p>
                </div>
                <MoneyInput
                  aria-label={`${r.title} amount`}
                  value={amountOf(r)}
                  onValueChange={(value) => setAmounts((a) => ({ ...a, [key(r)]: value }))}
                  aria-invalid={invalid}
                  className="h-11 w-32 shrink-0 text-lg font-bold"
                />
              </div>
              {r.amountVaries ? <p className="mt-2 text-[13px] text-warn-fg">Amount varies: check this month&apos;s bill</p> : null}
              <div className="mt-3.5 flex gap-2">
                <Button variant="ink" className="flex-1" disabled={pending || invalid} onClick={() => log([r])} aria-label={`Log ${r.title}`}>
                  Log it
                </Button>
                <Button variant="outline" disabled={pending} onClick={() => skip(r)} aria-label={`Skip ${r.title}`}>
                  Skip
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      {rules.length > 1 ? (
        <Button size="lg" className="w-full" disabled={pending || rules.some((r) => !parseAmountToCents(amountOf(r)))} onClick={() => log(rules)}>
          Log all {rules.length} · {formatCents(total)}
        </Button>
      ) : null}
    </div>
  );
}
