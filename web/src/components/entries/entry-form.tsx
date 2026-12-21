"use client";

import { CalendarDays, ChevronRight, CreditCard, ShoppingCart } from "lucide-react";
import { useActionState, useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { toast } from "sonner";
import { createTransactionAction, updateTransactionAction } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { DatePicker, describeDateLong } from "@/components/ui/date-picker";
import { FieldError } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { centsToField } from "@/lib/amount-input";
import { cn } from "@/lib/utils";
import type { ActionResult } from "@/lib/validation/action-result";
import type { TransactionRow } from "@/server/transactions";

export type Option = { id: string; name: string };

type Props = {
  today: string;
  categories: Option[];
  paymentMethods: Option[];
  /** The entry being edited; leave out to add a new one. */
  entry?: TransactionRow;
  /** After "Save entry" (or "Save changes"). "Save and add another" stays and clears the form. */
  onDone?: () => void;
};

/** One form for adding and editing an entry, laid out like the phone mockup. */
export function EntryForm(props: Props) {
  // Remounting the fields after "Save and add another" resets them to their defaults.
  const [generation, setGeneration] = useState(0);
  return <EntryFields key={generation} {...props} refocus={generation > 0} onAgain={() => setGeneration((g) => g + 1)} />;
}

type FormAction = (prev: ActionResult<unknown> | null, formData: FormData) => Promise<ActionResult<unknown>>;

function EntryFields({
  today,
  categories,
  paymentMethods,
  entry,
  onDone,
  onAgain,
  refocus,
}: Props & { onAgain: () => void; refocus: boolean }) {
  const editing = !!entry;
  const [state, action, pending] = useActionState((editing ? updateTransactionAction : createTransactionAction) as FormAction, null);
  // Which save button was pressed, so the result knows whether to leave or clear the form.
  const [again, setAgain] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);
  const [categoryId, setCategoryId] = useState(entry?.categoryId ?? "");
  const [paymentMethodId, setPaymentMethodId] = useState(entry?.paymentMethodId ?? "");
  const [showNotes, setShowNotes] = useState(!!entry?.notes);
  const errors = state && !state.ok ? state.fieldErrors : undefined;
  const id = (name: string) => `${editing ? `edit-${entry.id}` : "add"}-${name}`;

  useEffect(() => {
    if (!state?.ok) return;
    toast.success(editing ? "Changes saved" : "Entry saved");
    if (again) onAgain();
    else onDone?.();
    // Only a new result should trigger this, not a later click on the other button.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  useEffect(() => {
    if (refocus) amountRef.current?.focus({ preventScroll: true });
  }, [refocus]);

  const categoryName = categories.find((c) => c.id === categoryId)?.name;
  const paymentName = paymentMethods.find((p) => p.id === paymentMethodId)?.name;

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {editing ? <input type="hidden" name="id" value={entry.id} /> : null}
      {entry?.tagIds.map((tagId) => <input key={tagId} type="hidden" name="tagIds" value={tagId} />)}

      <fieldset>
        <legend className="sr-only">Type</legend>
        <div className="flex rounded-full bg-muted p-1">
          {(["expense", "income"] as const).map((type) => (
            <label
              key={type}
              className="flex h-10 flex-1 cursor-pointer items-center justify-center rounded-full text-[15px] font-medium text-muted-foreground has-checked:seg-thumb has-checked:font-semibold has-checked:text-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring"
            >
              <input type="radio" name="type" value={type} defaultChecked={(entry?.type ?? "expense") === type} className="sr-only" />
              {type === "expense" ? "Expense" : "Income"}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="py-1 text-center">
        <label htmlFor={id("amount")} className="text-[13px] text-muted-foreground">
          Amount
        </label>
        <MoneyInput
          ref={amountRef}
          id={id("amount")}
          name="amount"
          size="hero"
          defaultValue={entry ? centsToField(entry.amountCents) : ""}
          aria-invalid={!!errors?.amount}
          aria-describedby={errors?.amount ? id("amount-error") : undefined}
        />
        <FieldError id={id("amount-error")} messages={errors?.amount} />
      </div>

      <div>
        <div className="relative">
          <label htmlFor={id("title")} className="pointer-events-none absolute left-4 top-2 text-xs text-muted-foreground">
            What was it?
          </label>
          <input
            id={id("title")}
            name="title"
            maxLength={120}
            defaultValue={entry?.title}
            placeholder="Trader Joe's"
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
            display={categoryName ?? <span className="font-normal text-muted-foreground">Choose</span>}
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
            display={paymentName ?? <span className="font-normal text-muted-foreground">None</span>}
          >
            <option value="">None</option>
            {paymentMethods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SelectRow>
          <DatePicker name="date" today={today} defaultValue={entry?.date}>
            {(value) => (
              <button type="button" className={rowClass} aria-label={`Date, ${describeDateLong(value, today)}. Change`}>
                <RowBody icon={CalendarDays} label="Date" display={describeDateLong(value, today)} />
              </button>
            )}
          </DatePicker>
        </div>
        <FieldError messages={errors?.categoryId ?? errors?.date} />
      </div>

      {showNotes ? (
        <div>
          <label htmlFor={id("notes")} className="mb-1.5 block text-[13px] text-muted-foreground">
            Notes
          </label>
          <textarea
            id={id("notes")}
            name="notes"
            rows={3}
            maxLength={2000}
            defaultValue={entry?.notes}
            autoFocus={!editing}
            className="w-full rounded-2xl border border-input bg-card px-4 py-3 text-[15px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <FieldError messages={errors?.notes} />
        </div>
      ) : (
        <button type="button" onClick={() => setShowNotes(true)} className="-ml-1 h-11 self-start px-1 text-sm font-medium text-primary-strong">
          + Notes
        </button>
      )}

      {state && !state.ok && state.formError ? <FieldError messages={[state.formError]} /> : null}

      <div className="mt-2 flex flex-col gap-2.5">
        <Button type="submit" size="lg" className="w-full" disabled={pending} onClick={() => setAgain(false)}>
          {pending && !again ? "Saving…" : editing ? "Save changes" : "Save entry"}
        </Button>
        {editing ? null : (
          <Button type="submit" variant="secondary" className="h-12 w-full text-[15px]" disabled={pending} onClick={() => setAgain(true)}>
            {pending && again ? "Saving…" : "Save and add another"}
          </Button>
        )}
      </div>
    </form>
  );
}

const rowClass =
  "relative flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[15px] focus-within:bg-muted focus-visible:bg-muted focus-visible:outline-none";

function RowBody({ icon: Icon, label, display }: { icon: ComponentType<{ className?: string }>; label: string; display: ReactNode }) {
  return (
    <>
      <Icon className="size-[18px] shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="flex-1 text-muted-foreground">{label}</span>
      <span className="truncate font-semibold">{display}</span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground/70" aria-hidden="true" />
    </>
  );
}

/** A list row whose whole area is a native select, so phones show their own picker. */
function SelectRow({
  id,
  icon,
  label,
  name,
  value,
  onChange,
  display,
  invalid,
  children,
}: {
  id: string;
  icon: ComponentType<{ className?: string }>;
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  display: ReactNode;
  invalid?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={cn(rowClass, invalid && "bg-destructive/5")}>
      <RowBody icon={icon} label={label} display={display} />
      <select
        id={id}
        name={name}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        aria-invalid={invalid || undefined}
        className="absolute inset-0 cursor-pointer appearance-none opacity-0"
      >
        {children}
      </select>
    </div>
  );
}
