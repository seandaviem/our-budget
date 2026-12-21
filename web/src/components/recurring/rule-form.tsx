"use client";

import { CalendarDays, CalendarX2, CreditCard, Repeat, ShoppingCart } from "lucide-react";
import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { createRecurringRuleAction, updateRecurringRuleAction } from "@/app/actions";
import type { Option } from "@/components/entries/entry-form";
import { RowBody, rowClass, SelectRow } from "@/components/entries/form-rows";
import { Button } from "@/components/ui/button";
import { DatePicker, describeDateLong } from "@/components/ui/date-picker";
import { FieldError } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { centsToField } from "@/lib/amount-input";
import type { Cadence } from "@/lib/dates";
import { describeCadence } from "@/lib/recurring";
import type { ActionResult } from "@/lib/validation/action-result";
import type { RecurringRuleRow } from "@/server/recurring";

const PRESETS: [Cadence, number][] = [
  ["weekly", 1],
  ["weekly", 2],
  ["monthly", 1],
  ["monthly", 3],
  ["monthly", 6],
  ["yearly", 1],
];

type FormAction = (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;

/** Set up or change a recurring item, laid out like the add-entry form. */
export function RuleForm({
  rule,
  today,
  categories,
  paymentMethods,
  onDone,
}: {
  rule?: RecurringRuleRow;
  today: string;
  categories: Option[];
  paymentMethods: Option[];
  onDone: () => void;
}) {
  const editing = !!rule;
  const [state, action, pending] = useActionState((editing ? updateRecurringRuleAction : createRecurringRuleAction) as FormAction, null);
  const [type, setType] = useState<"expense" | "income">(rule?.type ?? "expense");
  const [amount, setAmount] = useState(rule ? centsToField(rule.amountCents) : "");
  const [categoryId, setCategoryId] = useState(rule?.categoryId ?? "");
  const [paymentMethodId, setPaymentMethodId] = useState(rule?.paymentMethodId ?? "");
  const [schedule, setSchedule] = useState(rule ? `${rule.cadence}:${rule.interval}` : "monthly:1");
  const [cadence, interval] = schedule.split(":") as [Cadence, string];
  const presets = PRESETS.some(([c, n]) => `${c}:${n}` === schedule) ? PRESETS : [...PRESETS, [cadence, Number(interval)] as [Cadence, number]];

  const errors = state && !state.ok ? state.fieldErrors : undefined;
  const id = (name: string) => `${rule ? `rule-${rule.id}` : "rule-new"}-${name}`;

  useEffect(() => {
    if (!state?.ok) return;
    toast.success(editing ? "Changes saved" : "Recurring item added");
    onDone();
    // Only a new result should trigger this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {rule ? <input type="hidden" name="id" value={rule.id} /> : null}
      <input type="hidden" name="cadence" value={cadence} />
      <input type="hidden" name="interval" value={interval} />

      <fieldset>
        <legend className="sr-only">Type</legend>
        <div className="flex rounded-full bg-muted p-1">
          {(["expense", "income"] as const).map((t) => (
            <label
              key={t}
              className="relative flex h-10 flex-1 cursor-pointer items-center justify-center rounded-full text-[15px] font-medium text-muted-foreground has-checked:seg-thumb has-checked:font-semibold has-checked:text-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring"
            >
              <input type="radio" name="type" value={t} checked={type === t} onChange={() => setType(t)} className="sr-only" />
              {t === "expense" ? "Expense" : "Income"}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="text-center">
        <label htmlFor={id("amount")} className="text-[13px] text-muted-foreground">
          Amount
        </label>
        <MoneyInput id={id("amount")} name="amount" size="hero" value={amount} onValueChange={setAmount} aria-invalid={!!errors?.amount} />
        <FieldError messages={errors?.amount} />
      </div>

      <div>
        <div className="relative">
          <label htmlFor={id("title")} className="pointer-events-none absolute left-4 top-2 text-xs text-muted-foreground">
            What is it?
          </label>
          <input
            id={id("title")}
            name="title"
            maxLength={120}
            defaultValue={rule?.title}
            placeholder="Netflix"
            autoComplete="off"
            aria-invalid={!!errors?.title}
            className="h-14 w-full rounded-2xl border border-input bg-card px-4 pb-2 pt-6 text-base font-medium placeholder:font-normal placeholder:text-muted-foreground/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive"
          />
        </div>
        <FieldError messages={errors?.title} />
      </div>

      <div>
        <div className="divide-y divide-border overflow-hidden rounded-2xl border border-transparent bg-card in-[[role=dialog]]:border-border">
          <SelectRow
            id={id("category")}
            icon={ShoppingCart}
            label="Category"
            name="categoryId"
            value={categoryId}
            onChange={setCategoryId}
            invalid={!!errors?.categoryId}
            display={categories.find((c) => c.id === categoryId)?.name ?? <span className="font-normal text-muted-foreground">Choose</span>}
          >
            <option value="" disabled>
              Choose a category
            </option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </SelectRow>
          <SelectRow
            id={id("payment")}
            icon={CreditCard}
            label="Paid with"
            name="paymentMethodId"
            value={paymentMethodId}
            onChange={setPaymentMethodId}
            display={paymentMethods.find((p) => p.id === paymentMethodId)?.name ?? <span className="font-normal text-muted-foreground">None</span>}
          >
            <option value="">None</option>
            {paymentMethods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SelectRow>
          <SelectRow
            id={id("schedule")}
            icon={Repeat}
            label="Repeats"
            name=""
            value={schedule}
            onChange={setSchedule}
            display={describeCadence(cadence, Number(interval))}
          >
            {presets.map(([c, n]) => (
              <option key={`${c}:${n}`} value={`${c}:${n}`}>
                {describeCadence(c, n)}
              </option>
            ))}
          </SelectRow>
          <DatePicker name="startDate" today={today} defaultValue={rule?.nextDueDate} future>
            {(value) => (
              <button type="button" className={rowClass} aria-label={`Next date, ${describeDateLong(value, today)}. Change`}>
                <RowBody icon={CalendarDays} label={editing ? "Next date" : "First date"} display={describeDateLong(value, today)} />
              </button>
            )}
          </DatePicker>
          <DatePicker name="endDate" today={today} defaultValue={rule?.endDate ?? ""} emptyLabel="No end date" future>
            {(value) => (
              <button type="button" className={rowClass} aria-label={`Ends, ${value ? describeDateLong(value, today) : "never"}. Change`}>
                <RowBody
                  icon={CalendarX2}
                  label="Ends"
                  display={value ? describeDateLong(value, today) : <span className="font-normal text-muted-foreground">Never</span>}
                />
              </button>
            )}
          </DatePicker>
        </div>
        <FieldError messages={errors?.categoryId ?? errors?.startDate ?? errors?.endDate ?? errors?.interval} />
      </div>

      <label className="flex items-start gap-3 rounded-2xl bg-card px-4 py-3 text-[15px] in-[[role=dialog]]:border in-[[role=dialog]]:border-border">
        <input type="checkbox" name="amountVaries" defaultChecked={rule?.amountVaries} className="mt-0.5 size-[18px] accent-[var(--primary)]" />
        <span>
          The amount changes each time
          <span className="block text-[13px] text-muted-foreground">You&apos;ll be reminded to check the bill before logging it.</span>
        </span>
      </label>

      {state && !state.ok && state.formError ? <FieldError messages={[state.formError]} /> : null}

      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending ? "Saving…" : editing ? "Save changes" : "Add recurring item"}
      </Button>
    </form>
  );
}
