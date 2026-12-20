"use client";

import { useActionState, useEffect, useRef } from "react";
import { createTransactionAction } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Label, Select } from "@/components/ui/input";

type Option = { id: string; name: string };

export function AddTransactionForm({ today, categories, paymentMethods }: { today: string; categories: Option[]; paymentMethods: Option[] }) {
  const [state, action, pending] = useActionState(createTransactionAction, null);
  const amountRef = useRef<HTMLInputElement>(null);
  const errors = state && !state.ok ? state.fieldErrors : undefined;

  useEffect(() => {
    // React resets the form after a successful action; put the cursor back on Amount for the next entry.
    if (state?.ok) amountRef.current?.focus();
  }, [state]);

  return (
    <form action={action} className="space-y-4" noValidate>
      <div className="space-y-1.5">
        <Label htmlFor="amount">Amount</Label>
        <Input ref={amountRef} id="amount" name="amount" inputMode="decimal" placeholder="0.00" autoComplete="off" aria-invalid={!!errors?.amount} />
        <FieldError messages={errors?.amount} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="type">Type</Label>
          <Select id="type" name="type" defaultValue="expense">
            <option value="expense">Expense</option>
            <option value="income">Income</option>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="date">Date</Label>
          <Input id="date" name="date" type="date" defaultValue={today} aria-invalid={!!errors?.date} />
          <FieldError messages={errors?.date} />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="title">Title</Label>
        <Input id="title" name="title" placeholder="Trader Joe's" maxLength={120} aria-invalid={!!errors?.title} />
        <FieldError messages={errors?.title} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="categoryId">Category</Label>
        <Select id="categoryId" name="categoryId" defaultValue="" aria-invalid={!!errors?.categoryId}>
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
        <Label htmlFor="paymentMethodId">Payment method</Label>
        <Select id="paymentMethodId" name="paymentMethodId" defaultValue="">
          <option value="">None</option>
          {paymentMethods.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="notes">Notes</Label>
        <Input id="notes" name="notes" placeholder="Optional" maxLength={2000} />
      </div>
      {state && !state.ok && state.formError ? <FieldError messages={[state.formError]} /> : null}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Saving…" : "Save entry"}
      </Button>
      <p className="sr-only" role="status">
        {state?.ok ? "Entry saved" : ""}
      </p>
    </form>
  );
}
