"use client";

import { Minus, Plus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { formatCents, parseAmountToCents } from "@/lib/money";
import { evenShares } from "@/lib/split";

export type PaybackDraft =
  | { mode: "none" }
  | { mode: "even"; ways: number; names: string[] }
  | { mode: "amount"; amount: string; name: string; received: boolean };

export type PaybackLine = { amount: number; personName: string; status: "expected" | "received" };

/** Turns the editor's state into the paybacks the server stores. */
export function paybackLines(draft: PaybackDraft, totalCents: number | null): PaybackLine[] {
  if (draft.mode === "even") {
    if (!totalCents) return [];
    return evenShares(totalCents, draft.ways)
      .slice(1)
      .map((amount, i) => ({ amount, personName: draft.names[i] ?? "", status: "expected" as const }))
      .filter((p) => p.amount > 0);
  }
  if (draft.mode === "amount") {
    const amount = parseAmountToCents(draft.amount);
    return amount ? [{ amount, personName: draft.name, status: draft.received ? "received" : "expected" }] : [];
  }
  return [];
}

/** The summary shown on the "Paying me back" row. */
export function describePayback(draft: PaybackDraft): string {
  if (draft.mode === "even") {
    const others = draft.ways - 1;
    return `Shared with ${others} ${others === 1 ? "person" : "people"}`;
  }
  if (draft.mode === "amount") {
    const amount = parseAmountToCents(draft.amount);
    if (!amount) return "Set an amount";
    return `${formatCents(amount)}${draft.name ? ` from ${draft.name}` : ""}`;
  }
  return "Nobody";
}

/** Who's paying you back for this purchase: split evenly, or a set amount from one person. */
export function PaybackEditor({
  draft,
  onChange,
  totalCents,
  people,
  idPrefix,
}: {
  draft: Exclude<PaybackDraft, { mode: "none" }>;
  onChange: (draft: PaybackDraft) => void;
  totalCents: number | null;
  people: string[];
  idPrefix: string;
}) {
  const listId = `${idPrefix}-people`;
  const shares = draft.mode === "even" && totalCents ? evenShares(totalCents, draft.ways) : null;

  return (
    <section aria-label="Paying me back" className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
      <datalist id={listId}>
        {people.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-semibold">Paying me back</h2>
        <button type="button" onClick={() => onChange({ mode: "none" })} className="h-9 text-sm font-medium text-primary-strong">
          Nobody
        </button>
      </div>
      <div role="radiogroup" aria-label="How" className="flex rounded-full bg-muted p-1 text-sm">
        {(
          [
            ["even", "Split evenly"],
            ["amount", "Set amount"],
          ] as const
        ).map(([mode, label]) => (
          <button
            key={mode}
            type="button"
            role="radio"
            aria-checked={draft.mode === mode}
            onClick={() => onChange(mode === "even" ? { mode, ways: 2, names: [] } : { mode, amount: "", name: "", received: false })}
            className="h-9 flex-1 rounded-full font-medium text-muted-foreground aria-checked:seg-thumb aria-checked:text-foreground"
          >
            {label}
          </button>
        ))}
      </div>

      {draft.mode === "even" ? (
        <>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-muted-foreground" id={`${idPrefix}-ways`}>
              People sharing, including you
            </span>
            <div className="flex items-center gap-2" role="group" aria-labelledby={`${idPrefix}-ways`}>
              <button
                type="button"
                aria-label="Fewer people"
                disabled={draft.ways <= 2}
                onClick={() => onChange({ ...draft, ways: draft.ways - 1, names: draft.names.slice(0, draft.ways - 2) })}
                className="grid size-9 place-items-center rounded-full border border-input disabled:opacity-30"
              >
                <Minus className="size-4" aria-hidden="true" />
              </button>
              <span className="w-6 text-center font-semibold tabular-nums" aria-live="polite">
                {draft.ways}
              </span>
              <button
                type="button"
                aria-label="More people"
                disabled={draft.ways >= 12}
                onClick={() => onChange({ ...draft, ways: draft.ways + 1 })}
                className="grid size-9 place-items-center rounded-full border border-input disabled:opacity-30"
              >
                <Plus className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>
          <ul className="flex flex-col gap-2">
            {Array.from({ length: draft.ways - 1 }, (_, i) => (
              <li key={i} className="flex items-center gap-2">
                <Input
                  aria-label={`Person ${i + 1} name`}
                  placeholder={`Person ${i + 1} (optional)`}
                  list={listId}
                  value={draft.names[i] ?? ""}
                  onChange={(e) => {
                    const names = [...draft.names];
                    names[i] = e.target.value;
                    onChange({ ...draft, names });
                  }}
                  className="h-11 flex-1"
                />
                <span className="w-24 text-right text-sm font-semibold tabular-nums">{shares ? formatCents(shares[i + 1]) : "—"}</span>
              </li>
            ))}
          </ul>
          <p className="text-[13px] text-muted-foreground">
            {shares ? `Your share is ${formatCents(shares[0])}. The rest shows as owed to you until it's paid back.` : "Enter the total to see each share."}
          </p>
        </>
      ) : (
        <>
          <div className="flex items-center gap-2">
            <Input
              aria-label="Who"
              placeholder="Who (optional)"
              list={listId}
              value={draft.name}
              onChange={(e) => onChange({ ...draft, name: e.target.value })}
              className="h-11 flex-1"
            />
            <MoneyInput aria-label="Payback amount" value={draft.amount} onValueChange={(amount) => onChange({ ...draft, amount })} className="h-11 w-32" />
          </div>
          <label className="flex items-center gap-2.5 text-sm">
            <input
              type="checkbox"
              checked={draft.received}
              onChange={(e) => onChange({ ...draft, received: e.target.checked })}
              className="size-[18px] accent-[var(--primary)]"
            />
            Already paid back
          </label>
        </>
      )}
    </section>
  );
}
