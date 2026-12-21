"use client";

import { DayPicker } from "@daypicker/react";
import "@daypicker/react/style.css";
import { Popover } from "radix-ui";
import { useState, type ReactNode } from "react";
import { addDays } from "@/lib/dates";

export { describeDate, describeDateLong } from "@/lib/describe-date";
import { cn } from "@/lib/utils";

function toDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function toIso(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/**
 * A date chooser that opens from any trigger (the add form uses a list row). It holds the
 * value and submits a calendar date ("YYYY-MM-DD") under `name`, so entries never shift
 * across time zones. Today and Yesterday are one tap; anything else is on the calendar.
 */
export function DatePicker({
  name,
  today,
  defaultValue,
  children,
  emptyLabel,
  future = false,
}: {
  name: string;
  today: string;
  defaultValue?: string;
  /** Allow no date at all; the chip with this label clears it (e.g. "No end date"). */
  emptyLabel?: string;
  /** Offer dates years ahead (recurring items), not only the next year. */
  future?: boolean;
  /** Renders the trigger's content for the current value. */
  children: (value: string) => ReactNode;
}) {
  const [value, setValue] = useState(defaultValue ?? (emptyLabel ? "" : today));
  const [open, setOpen] = useState(false);
  const yesterday = addDays(today, -1);
  const pick = (iso: string) => {
    setValue(iso);
    setOpen(false);
  };
  const chip = (iso: string, label: string) => (
    <button
      type="button"
      onClick={() => pick(iso)}
      aria-pressed={value === iso}
      className="h-10 flex-1 rounded-full border border-input text-sm font-medium aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary-strong"
    >
      {label}
    </button>
  );

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <input type="hidden" name={name} value={value} />
      <Popover.Trigger asChild>{children(value)}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          collisionPadding={12}
          className="glass-panel z-50 w-[min(22rem,calc(100vw-1.5rem))] rounded-2xl p-3"
        >
          <div className="flex gap-2 pb-2">
            {emptyLabel ? chip("", emptyLabel) : null}
            {chip(today, "Today")}
            {emptyLabel ? null : chip(yesterday, "Yesterday")}
          </div>
          <DayPicker
            mode="single"
            required
            selected={value ? toDate(value) : undefined}
            defaultMonth={toDate(value || today)}
            onSelect={(date) => date && pick(toIso(date))}
            captionLayout="dropdown"
            startMonth={new Date(2015, 0)}
            endMonth={toDate(addDays(today, future ? 366 * 10 : 366))}
            className={cn("mx-auto")}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
