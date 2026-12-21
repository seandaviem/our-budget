"use client";

import { ArrowDown, ArrowUp, ChevronRight, Plus } from "lucide-react";
import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  createCatalogItemAction,
  mergeCatalogItemsAction,
  renameCatalogItemAction,
  reorderCatalogAction,
  setCatalogArchivedAction,
} from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import type { CatalogKind, CatalogRow } from "@/server/catalog";

const words = {
  category: { one: "category", title: "Category", plural: "categories", placeholder: "New category, like Pets" },
  card: { one: "card", title: "Card", plural: "cards", placeholder: "New card, like Amex Gold" },
} as const;

const entries = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "entry" : "entries"}`;

/**
 * Categories or cards: add, rename, put in order (the order pickers show them in),
 * merge one into another, or archive one you no longer use.
 */
export function CatalogSettings({ kind, rows }: { kind: CatalogKind; rows: CatalogRow[] }) {
  const w = words[kind];
  const active = rows.filter((r) => !r.archived);
  const archived = rows.filter((r) => r.archived);
  const [order, setOrder] = useOptimistic(active, (_current, next: CatalogRow[]) => next);
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState<CatalogRow | null>(null);
  const [name, setName] = useState("");

  const move = (index: number, by: -1 | 1) => {
    const next = [...order];
    const [item] = next.splice(index, 1);
    next.splice(index + by, 0, item);
    start(async () => {
      setOrder(next);
      const result = await reorderCatalogAction(
        kind,
        next.map((r) => r.id),
      );
      if (!result.ok) toast.error(result.formError ?? "Couldn't save that order.");
    });
  };

  const add = () =>
    start(async () => {
      const result = await createCatalogItemAction(kind, name);
      if (!result.ok) toast.error(result.formError ?? `Couldn't add that ${w.one}.`);
      else {
        toast.success(`Added ${name.trim()}`);
        setName("");
      }
    });

  return (
    <div className="space-y-3">
      <ul className="divide-y divide-border" aria-label={w.plural.charAt(0).toUpperCase() + w.plural.slice(1)}>
        {order.map((row, i) => (
          <li key={row.id} className="flex items-center gap-1 py-1.5">
            <button
              type="button"
              onClick={() => setEditing(row)}
              className="-ml-2 flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg px-2 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-medium">
                  <span className="sr-only">Edit </span>
                  {row.name}
                  <span className="sr-only">,</span>
                </span>
                <span className="block text-xs text-muted-foreground">{entries(row.entries)}</span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
            <Button type="button" size="icon" variant="ghost" disabled={pending || i === 0} onClick={() => move(i, -1)} aria-label={`Move ${row.name} up`}>
              <ArrowUp className="size-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              disabled={pending || i === order.length - 1}
              onClick={() => move(i, 1)}
              aria-label={`Move ${row.name} down`}
            >
              <ArrowDown className="size-4" aria-hidden="true" />
            </Button>
          </li>
        ))}
      </ul>

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) add();
        }}
      >
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={w.placeholder} aria-label={`New ${w.one} name`} maxLength={60} />
        <Button type="submit" variant="secondary" className="h-12 shrink-0 gap-1.5" disabled={pending || !name.trim()}>
          <Plus className="size-4" aria-hidden="true" />
          Add
        </Button>
      </form>

      {archived.length ? (
        <details className="rounded-xl border border-border px-3 py-2">
          <summary className="cursor-pointer py-1 text-sm font-medium text-muted-foreground">Archived ({archived.length})</summary>
          <ul className="divide-y divide-border">
            {archived.map((row) => (
              <li key={row.id} className="flex items-center gap-2 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px]">{row.name}</span>
                  <span className="block text-xs text-muted-foreground">{entries(row.entries)}</span>
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      const result = await setCatalogArchivedAction(kind, row.id, false);
                      if (!result.ok) toast.error(result.formError ?? "Couldn't bring that back.");
                      else toast.success(`${row.name} is back`);
                    })
                  }
                >
                  Unarchive
                </Button>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <Sheet open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        {editing ? <EditSheet key={editing.id} kind={kind} row={editing} others={active.filter((r) => r.id !== editing.id)} onDone={() => setEditing(null)} /> : null}
      </Sheet>
    </div>
  );
}

function EditSheet({ kind, row, others, onDone }: { kind: CatalogKind; row: CatalogRow; others: CatalogRow[]; onDone: () => void }) {
  const w = words[kind];
  const [name, setName] = useState(row.name);
  const [into, setInto] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  const target = others.find((o) => o.id === into);

  const rename = () =>
    start(async () => {
      const result = await renameCatalogItemAction(kind, row.id, name);
      if (!result.ok) toast.error(result.formError ?? "Couldn't rename that.");
      else {
        toast.success(`Renamed to ${name.trim()}`);
        onDone();
      }
    });

  const merge = () =>
    start(async () => {
      const result = await mergeCatalogItemsAction(kind, row.id, into);
      if (!result.ok) toast.error(result.formError ?? "Couldn't merge those.");
      else {
        toast.success(`Merged ${row.name} into ${target?.name}. ${entries(result.data.moved)} moved.`);
        onDone();
      }
    });

  const archive = () =>
    start(async () => {
      const result = await setCatalogArchivedAction(kind, row.id, true);
      if (!result.ok) toast.error(result.formError ?? "Couldn't archive that.");
      else {
        toast.success(`Archived ${row.name}`);
        onDone();
      }
    });

  return (
    <SheetContent title={`Edit ${w.one}`} description={`${row.name} · ${entries(row.entries)}`}>
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          rename();
        }}
      >
        <Label htmlFor="catalog-name">Name</Label>
        <div className="flex gap-2">
          <Input id="catalog-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
          <Button type="submit" className="h-12 shrink-0" disabled={pending || !name.trim() || name.trim() === row.name}>
            Save
          </Button>
        </div>
      </form>

      {others.length ? (
        <section className="space-y-2 rounded-2xl border border-border p-4" aria-labelledby="merge-title">
          <h3 id="merge-title" className="text-[15px] font-semibold">
            Merge into another {w.one}
          </h3>
          <p className="text-[13px] text-muted-foreground">
            Moves all of {row.name}&apos;s entries{kind === "category" ? ", recurring items and its target" : " and recurring items"} over, then archives {row.name}.
          </p>
          <Label htmlFor="merge-into" className="sr-only">
            Merge into
          </Label>
          <Select
            id="merge-into"
            value={into}
            onChange={(e) => {
              setInto(e.target.value);
              setConfirming(false);
            }}
          >
            <option value="">Pick a {w.one}</option>
            {others.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </Select>
          {confirming && target ? (
            <div className="space-y-2 rounded-xl bg-muted p-3">
              <p className="text-[13px]">
                Move {entries(row.entries)} from {row.name} to {target.name}? This can&apos;t be undone automatically.
              </p>
              <div className="flex gap-2">
                <Button type="button" variant="ghost" className="flex-1" onClick={() => setConfirming(false)}>
                  Cancel
                </Button>
                <Button type="button" className="flex-1" disabled={pending} onClick={merge}>
                  {pending ? "Merging…" : "Yes, merge"}
                </Button>
              </div>
            </div>
          ) : (
            <Button type="button" variant="secondary" className="w-full" disabled={!target} onClick={() => setConfirming(true)}>
              Merge
            </Button>
          )}
        </section>
      ) : null}

      <div className="space-y-1">
        <Button type="button" variant="ghost" className="w-full text-destructive hover:bg-destructive/10" disabled={pending} onClick={archive}>
          Archive {row.name}
        </Button>
        <p className="text-center text-xs text-muted-foreground">Hidden from new entries. Past entries keep it, and you can unarchive it any time.</p>
      </div>
    </SheetContent>
  );
}
