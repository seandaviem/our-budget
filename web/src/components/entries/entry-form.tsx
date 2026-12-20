"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { createTransactionAction, updateTransactionAction } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { FieldError, Input, Label, Select } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { centsToField } from "@/lib/amount-input";
import type { ActionResult } from "@/lib/validation/action-result";
import type { TransactionRow } from "@/server/transactions";

export type Option = { id: string; name: string };

type Props = {
  today: string;
  categories: Option[];
  paymentMethods: Option[];
  /** The entry being edited; leave out to add a new one. */
  entry?: TransactionRow;
  onSaved?: () => void;
};

/** One form for adding and editing an entry, so both behave the same. */
export function EntryForm(props: Props) {
  // Remounting the fields after each new entry resets them to their defaults.
  const [generation, setGeneration] = useState(0);
  return <EntryFields key={generation} {...props} refocus={generation > 0} onCreated={() => setGeneration((g) => g + 1)} />;
}

type FormAction = (prev: ActionResult<unknown> | null, formData: FormData) => Promise<ActionResult<unknown>>;

function EntryFields({
  today,
  categories,
  paymentMethods,
  entry,
  onSaved,
  onCreated,
  refocus,
}: Props & { onCreated: () => void; refocus: boolean }) {
  const editing = !!entry;
  const [state, action, pending] = useActionState((editing ? updateTransactionAction : createTransactionAction) as FormAction, null);
  const amountRef = useRef<HTMLInputElement>(null);
  const errors = state && !state.ok ? state.fieldErrors : undefined;
  const idPrefix = editing ? `edit-${entry.id}` : "add";

  useEffect(() => {
    if (!state?.ok) return;
    toast.success(editing ? "Changes saved" : "Entry saved");
    onSaved?.();
    if (!editing) onCreated();
  }, [state, editing, onSaved, onCreated]);

  useEffect(() => {
    // After adding an entry, the remounted form puts the cursor back on Amount for the next one.
    if (refocus) amountRef.current?.focus({ preventScroll: true });
  }, [refocus]);

  const field = (name: string) => `${idPrefix}-${name}`;

  return (
    <form action={action} className="space-y-4" noValidate>
      {editing ? <input type="hidden" name="id" value={entry.id} /> : null}
      {entry?.tagIds.map((tagId) => <input key={tagId} type="hidden" name="tagIds" value={tagId} />)}

      <fieldset className="space-y-1.5">
        <legend className="sr-only">Type</legend>
        <div className="grid grid-cols-2 rounded-lg bg-muted p-1 text-sm font-medium">
          {(["expense", "income"] as const).map((type) => (
            <label
              key={type}
              className="flex h-10 cursor-pointer items-center justify-center rounded-md text-muted-foreground has-checked:bg-card has-checked:text-foreground has-checked:shadow-sm has-focus-visible:ring-2 has-focus-visible:ring-ring"
            >
              <input type="radio" name="type" value={type} defaultChecked={(entry?.type ?? "expense") === type} className="sr-only" />
              {type === "expense" ? "Expense" : "Income"}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="space-y-1.5">
        <Label htmlFor={field("amount")}>Amount</Label>
        <MoneyInput
          ref={amountRef}
          id={field("amount")}
          name="amount"
          size="lg"
          defaultValue={entry ? centsToField(entry.amountCents) : ""}
          aria-invalid={!!errors?.amount}
          aria-describedby={errors?.amount ? field("amount-error") : undefined}
        />
        <FieldError id={field("amount-error")} messages={errors?.amount} />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={field("title")}>Title</Label>
        <Input id={field("title")} name="title" placeholder="Trader Joe's" maxLength={120} defaultValue={entry?.title} aria-invalid={!!errors?.title} />
        <FieldError messages={errors?.title} />
      </div>

      <div className="space-y-1.5">
        <p id={field("date-label")} className="text-sm font-medium">
          Date
        </p>
        <DatePicker id={field("date")} labelledBy={field("date-label")} name="date" today={today} defaultValue={entry?.date} invalid={!!errors?.date} />
        <FieldError messages={errors?.date} />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={field("category")}>Category</Label>
          <Select id={field("category")} name="categoryId" defaultValue={entry?.categoryId ?? ""} aria-invalid={!!errors?.categoryId}>
            <option value="" disabled>
              Choose a category
            </option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <FieldError messages={errors?.categoryId} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={field("payment")}>Payment method</Label>
          <Select id={field("payment")} name="paymentMethodId" defaultValue={entry?.paymentMethodId ?? ""}>
            <option value="">None</option>
            {paymentMethods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={field("notes")}>Notes</Label>
        <textarea
          id={field("notes")}
          name="notes"
          rows={2}
          placeholder="Optional"
          maxLength={2000}
          defaultValue={entry?.notes}
          className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <FieldError messages={errors?.notes} />
      </div>

      {state && !state.ok && state.formError ? <FieldError messages={[state.formError]} /> : null}
      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending ? "Saving…" : editing ? "Save changes" : "Save entry"}
      </Button>
    </form>
  );
}
