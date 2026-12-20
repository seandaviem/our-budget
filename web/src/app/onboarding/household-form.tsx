"use client";

import { useActionState } from "react";
import { createHouseholdAction } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Label } from "@/components/ui/input";

export function HouseholdForm() {
  const [state, action, pending] = useActionState(createHouseholdAction, null);
  const errors = state && !state.ok ? state.fieldErrors : undefined;
  return (
    <form action={action} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="name">Household name</Label>
        <Input id="name" name="name" placeholder="The Smiths" required maxLength={60} aria-invalid={!!errors?.name} />
        <FieldError messages={errors?.name} />
      </div>
      {state && !state.ok && state.formError ? <FieldError messages={[state.formError]} /> : null}
      <Button type="submit" className="w-full" disabled={pending}>
        Create household
      </Button>
    </form>
  );
}
