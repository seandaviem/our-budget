"use client";

import { Search, SlidersHorizontal, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { Option } from "@/components/entries/entry-form";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { describeDate } from "@/lib/describe-date";
import { datePresets, type EntryFilters, filtersToQuery } from "@/lib/filters";
import { cn } from "@/lib/utils";

type Props = {
  filters: EntryFilters;
  today: string;
  categories: Option[];
  paymentMethods: Option[];
  tags: Option[];
};

/**
 * Search and filters for Activity. Everything lives in the URL, so a filtered view
 * can be bookmarked, shared, or exported as-is.
 */
export function ActivityFilters({ filters, today, categories, paymentMethods, tags }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, start] = useTransition();
  const [q, setQ] = useState(filters.q ?? "");
  const [open, setOpen] = useState(false);
  const lastQ = useRef(filters.q ?? "");

  const go = (next: EntryFilters) => start(() => router.replace(`${pathname}${filtersToQuery(next)}`, { scroll: false }));

  // Search as you type, a moment after the last key.
  useEffect(() => {
    const trimmed = q.trim();
    if (trimmed === lastQ.current) return;
    const timer = setTimeout(() => {
      lastQ.current = trimmed;
      go({ ...filters, q: trimmed || undefined });
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the typed text should restart the timer
  }, [q]);

  const nameOf = (list: Option[], id?: string) => list.find((o) => o.id === id)?.name ?? "Unknown";
  const chips: { key: keyof EntryFilters; label: string }[] = [];
  if (filters.type) chips.push({ key: "type", label: filters.type === "income" ? "Income" : "Spending" });
  if (filters.categoryId) chips.push({ key: "categoryId", label: nameOf(categories, filters.categoryId) });
  if (filters.paymentMethodId) chips.push({ key: "paymentMethodId", label: nameOf(paymentMethods, filters.paymentMethodId) });
  if (filters.tagId) chips.push({ key: "tagId", label: `#${nameOf(tags, filters.tagId)}` });
  if (filters.from || filters.to) chips.push({ key: "from", label: rangeLabel(filters, today) });
  if (filters.owed) chips.push({ key: "owed", label: "Still owed" });

  const remove = (key: keyof EntryFilters) => go({ ...filters, [key]: undefined, ...(key === "from" ? { to: undefined } : {}) });
  const count = chips.length;

  return (
    <div className="space-y-2.5" aria-busy={pending}>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search titles and notes"
            aria-label="Search entries"
            className="pl-10"
            enterKeyHint="search"
          />
        </div>
        <Button type="button" variant="outline" className="h-12 shrink-0 gap-2 px-4" onClick={() => setOpen(true)}>
          <SlidersHorizontal className="size-4" aria-hidden="true" />
          <span className="sr-only sm:not-sr-only">Filters</span>
          {count ? (
            <span className="grid size-5 place-items-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
              <span className="sr-only">, </span>
              {count}
              <span className="sr-only"> on</span>
            </span>
          ) : null}
        </Button>
      </div>
      {count ? (
        <ul className="flex flex-wrap items-center gap-2" aria-label="Filters on">
          {chips.map((chip) => (
            <li key={chip.key}>
              <button
                type="button"
                onClick={() => remove(chip.key)}
                className="flex h-8 items-center gap-1.5 rounded-full bg-muted pl-3 pr-2 text-[13px] font-medium hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={`Remove filter: ${chip.label}`}
              >
                {chip.label}
                <X className="size-3.5 text-muted-foreground" aria-hidden="true" />
              </button>
            </li>
          ))}
          <li>
            <button
              type="button"
              className="h-8 px-2 text-[13px] font-medium text-primary-strong hover:underline"
              onClick={() => go(filters.q ? { q: filters.q } : {})}
            >
              Clear filters
            </button>
          </li>
        </ul>
      ) : null}
      <Sheet open={open} onOpenChange={setOpen}>
        {open ? (
          <FilterSheet
            filters={filters}
            today={today}
            categories={categories}
            paymentMethods={paymentMethods}
            tags={tags}
            onApply={(next) => {
              setOpen(false);
              go({ ...next, q: filters.q });
            }}
          />
        ) : null}
      </Sheet>
    </div>
  );
}

function FilterSheet({ filters, today, categories, paymentMethods, tags, onApply }: Props & { onApply: (f: EntryFilters) => void }) {
  const [draft, setDraft] = useState<EntryFilters>(filters);
  const set = (patch: Partial<EntryFilters>) => setDraft((d) => ({ ...d, ...patch }));
  const presets = datePresets(today);
  const activePreset = presets.find((p) => p.from === draft.from && p.to === draft.to)?.key;

  return (
    <SheetContent title="Filters" description="Narrow down what Activity shows.">
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          onApply(draft);
        }}
      >
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Type</legend>
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1">
            {([undefined, "expense", "income"] as const).map((t) => (
              <button
                key={t ?? "all"}
                type="button"
                aria-pressed={draft.type === t}
                onClick={() => set({ type: t })}
                className={cn(
                  "h-10 rounded-lg text-sm font-semibold text-muted-foreground",
                  draft.type === t && "bg-card text-foreground shadow-sm",
                )}
              >
                {t === "expense" ? "Spending" : t === "income" ? "Income" : "All"}
              </button>
            ))}
          </div>
        </fieldset>

        <OptionSelect id="filter-category" label="Category" value={draft.categoryId} options={categories} anyLabel="Any category" onChange={(v) => set({ categoryId: v })} />
        <OptionSelect id="filter-card" label="Card" value={draft.paymentMethodId} options={paymentMethods} anyLabel="Any card" onChange={(v) => set({ paymentMethodId: v })} />
        {tags.length ? <OptionSelect id="filter-tag" label="Tag" value={draft.tagId} options={tags} anyLabel="Any tag" onChange={(v) => set({ tagId: v })} /> : null}

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Dates</legend>
          <div className="flex flex-wrap gap-2">
            {presets.map((p) => (
              <button
                key={p.key}
                type="button"
                aria-pressed={activePreset === p.key}
                onClick={() => set(activePreset === p.key ? { from: undefined, to: undefined } : { from: p.from, to: p.to })}
                className={cn(
                  "h-9 rounded-full border border-border px-3.5 text-[13px] font-medium",
                  activePreset === p.key && "border-primary bg-primary text-primary-foreground",
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3 pt-1">
            <div className="space-y-1">
              <Label htmlFor="filter-from">From</Label>
              <Input id="filter-from" type="date" value={draft.from ?? ""} onChange={(e) => set({ from: e.target.value || undefined })} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="filter-to">To</Label>
              <Input id="filter-to" type="date" value={draft.to ?? ""} onChange={(e) => set({ to: e.target.value || undefined })} />
            </div>
          </div>
        </fieldset>

        <label className="flex min-h-11 items-center gap-3 text-[15px]">
          <input type="checkbox" className="size-5 accent-primary" checked={!!draft.owed} onChange={(e) => set({ owed: e.target.checked || undefined })} />
          Only entries someone still owes me for
        </label>

        <div className="glass-panel sticky -bottom-5 -mx-5 -mb-5 flex gap-2 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3">
          <Button type="button" variant="ghost" className="flex-1" onClick={() => setDraft({})}>
            Reset
          </Button>
          <Button type="submit" className="flex-[2]">
            Show entries
          </Button>
        </div>
      </form>
    </SheetContent>
  );
}

function OptionSelect({
  id,
  label,
  value,
  options,
  anyLabel,
  onChange,
}: {
  id: string;
  label: string;
  value?: string;
  options: Option[];
  anyLabel: string;
  onChange: (v: string | undefined) => void;
}) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <Select id={id} value={value ?? ""} onChange={(e) => onChange(e.target.value || undefined)}>
        <option value="">{anyLabel}</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </Select>
    </div>
  );
}

function rangeLabel(f: EntryFilters, today: string): string {
  const preset = datePresets(today).find((p) => p.from === f.from && p.to === f.to);
  if (preset) return preset.label;
  const short = (iso: string) => describeDate(iso, today);
  if (f.from && f.to) return `${short(f.from)} – ${short(f.to)}`;
  return f.from ? `From ${short(f.from)}` : `Until ${short(f.to!)}`;
}
