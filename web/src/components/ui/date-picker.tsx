"use client";

import { DayPicker } from "@daypicker/react";
import "@daypicker/react/style.css";
import { CalendarDays } from "lucide-react";
import { Popover } from "radix-ui";
import { useState } from "react";
import { addDays } from "@/lib/dates";
import { cn } from "@/lib/utils";

function toDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function toIso(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** "Today", "Yesterday", or "Fri, Dec 18" (with the year when it isn't this year). */
export function describeDate(iso: string, today: string): string {
  if (iso === today) return "Today";
  if (iso === addDays(today, -1)) return "Yesterday";
  const sameYear = iso.slice(0, 4) === today.slice(0, 4);
  return toDate(iso).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

/**
 * Date field: quick Today / Yesterday chips plus a calendar in a popover. Submits a
 * calendar date ("YYYY-MM-DD") under `name`, so entries never shift across time zones.
 */
export function DatePicker({
  id,
  labelledBy,
  name,
  today,
  defaultValue,
  invalid,
}: {
  id: string;
  /** Id of the visible label, which names the whole group (chips and calendar button). */
  labelledBy: string;
  name: string;
  today: string;
  defaultValue?: string;
  invalid?: boolean;
}) {
  const [value, setValue] = useState(defaultValue ?? today);
  const [open, setOpen] = useState(false);
  const yesterday = addDays(today, -1);
  const chip = (iso: string, label: string) => (
    <button
      type="button"
      onClick={() => setValue(iso)}
      aria-pressed={value === iso}
      className="h-10 rounded-full border px-3 text-sm aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary"
    >
      {label}
    </button>
  );

  return (
    <div role="group" aria-labelledby={labelledBy} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name={name} value={value} />
      {chip(today, "Today")}
      {chip(yesterday, "Yesterday")}
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger
          id={id}
          aria-invalid={invalid || undefined}
          className={cn(
            "inline-flex h-10 items-center gap-2 rounded-full border px-3 text-sm aria-invalid:border-destructive",
            value !== today && value !== yesterday && "border-primary bg-primary/10 text-primary",
          )}
        >
          <CalendarDays className="size-4" aria-hidden="true" />
          <span>{value === today || value === yesterday ? "Pick a date" : describeDate(value, today)}</span>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content align="start" sideOffset={8} className="glass-panel z-50 rounded-xl p-3 shadow-xl">
            <DayPicker
              mode="single"
              required
              selected={toDate(value)}
              defaultMonth={toDate(value)}
              onSelect={(date) => {
                if (date) setValue(toIso(date));
                setOpen(false);
              }}
              captionLayout="dropdown"
              startMonth={new Date(2015, 0)}
              endMonth={toDate(addDays(today, 366))}
            />
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}
