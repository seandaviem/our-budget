"use client";

import { Plus, X } from "lucide-react";
import { Select } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { formatCents, parseAmountToCents } from "@/lib/money";
import { remainingCents } from "@/lib/split";
import { cn } from "@/lib/utils";
import type { Option } from "./entry-form";

export type SplitLine = { key: string; categoryId: string; amount: string };

export const newSplitLine = (categoryId = "", amount = ""): SplitLine => ({ key: crypto.randomUUID(), categoryId, amount });

/** One receipt split across categories: each part has a category and an amount. */
export function SplitEditor({
  lines,
  onChange,
  totalCents,
  categories,
  onCancel,
  idPrefix,
}: {
  lines: SplitLine[];
  onChange: (lines: SplitLine[]) => void;
  totalCents: number | null;
  categories: Option[];
  onCancel: () => void;
  idPrefix: string;
}) {
  const left = totalCents === null ? null : remainingCents(totalCents, lines.map((l) => parseAmountToCents(l.amount)));
  const update = (key: string, patch: Partial<SplitLine>) => onChange(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  return (
    <section aria-label="Split across categories" className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-semibold">Split across categories</h2>
        <button type="button" onClick={onCancel} className="h-9 text-sm font-medium text-primary-strong">
          Don&apos;t split
        </button>
      </div>
      <ul className="flex flex-col gap-2.5">
        {lines.map((line, i) => (
          <li key={line.key} className="flex items-center gap-2">
            <Select
              aria-label={`Part ${i + 1} category`}
              id={`${idPrefix}-split-${i}-category`}
              value={line.categoryId}
              onChange={(e) => update(line.key, { categoryId: e.target.value })}
              className="h-11 min-w-0 flex-1"
            >
              <option value="" disabled>
                Category
              </option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
            <MoneyInput
              aria-label={`Part ${i + 1} amount`}
              value={line.amount}
              onValueChange={(amount) => update(line.key, { amount })}
              className="h-11 w-32 shrink-0"
            />
            <button
              type="button"
              aria-label={`Remove part ${i + 1}`}
              disabled={lines.length <= 2}
              onClick={() => onChange(lines.filter((l) => l.key !== line.key))}
              className="grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted disabled:opacity-30"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between gap-2 text-sm">
        <button
          type="button"
          onClick={() => onChange([...lines, newSplitLine("", left && left > 0 ? formatCents(left).replace("$", "") : "")])}
          disabled={lines.length >= 12}
          className="inline-flex h-9 items-center gap-1 font-medium text-primary-strong disabled:opacity-40"
        >
          <Plus className="size-4" aria-hidden="true" />
          Add a part
        </button>
        <p aria-live="polite" className={cn("tabular-nums", left === 0 ? "text-income" : "text-warn-fg")}>
          {left === null ? "Enter the total first" : left === 0 ? "Adds up" : left > 0 ? `${formatCents(left)} left` : `${formatCents(-left)} over`}
        </p>
      </div>
    </section>
  );
}
