"use client";

import { DayPicker } from "@daypicker/react";
import "@daypicker/react/style.css";
import { Popover } from "radix-ui";
import { useState, type ReactNode } from "react";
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

/** "Today, Dec 20" / "Yesterday, Dec 19" / "Fri, Dec 18". */
export function describeDateLong(iso: string, today: string): string {
  const short = toDate(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const relative = describeDate(iso, today);
  return relative === "Today" || relative === "Yesterday" ? `${relative}, ${short}` : relative;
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
}: {
  name: string;
  today: string;
  defaultValue?: string;
  /** Renders the trigger's content for the current value. */
  children: (value: string) => ReactNode;
}) {
  const [value, setValue] = useState(defaultValue ?? today);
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
            {chip(today, "Today")}
            {chip(yesterday, "Yesterday")}
          </div>
          <DayPicker
            mode="single"
            required
            selected={toDate(value)}
            defaultMonth={toDate(value)}
            onSelect={(date) => date && pick(toIso(date))}
            captionLayout="dropdown"
            startMonth={new Date(2015, 0)}
            endMonth={toDate(addDays(today, 366))}
            className={cn("mx-auto")}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
