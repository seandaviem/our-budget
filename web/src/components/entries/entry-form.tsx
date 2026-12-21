"use client";

import { CalendarDays, ChevronRight, CreditCard, Shapes, ShoppingCart, Users } from "lucide-react";
import { useActionState, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import { toast } from "sonner";
import { createTransactionAction, updateTransactionAction } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { DatePicker, describeDateLong } from "@/components/ui/date-picker";
import { FieldError } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { centsToField } from "@/lib/amount-input";
import { parseAmountToCents } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { ActionResult } from "@/lib/validation/action-result";
import type { TitleSuggestion, TransactionRow } from "@/server/transactions";
import { describePayback, PaybackEditor, paybackLines, type PaybackDraft } from "./payback-editor";
import { newSplitLine, SplitEditor, type SplitLine } from "./split-editor";
import { TagPicker } from "./tag-picker";

export type Option = { id: string; name: string };

/** Values to start a new entry from ("Log again"). */
export type Prefill = Pick<TransactionRow, "type" | "title" | "amountCents" | "categoryId" | "paymentMethodId" | "notes" | "tagIds">;

export type EntryFormProps = {
  today: string;
  categories: Option[];
  paymentMethods: Option[];
  tags: Option[];
  /** Names of people who have paid you back before, offered when adding a payback. */
  people?: string[];
  /** Past titles with their usual category, card and amount, for autofill. */
  suggestions?: TitleSuggestion[];
  /** The card to fill in on a new entry (the one you used last). */
  defaultPaymentMethodId?: string | null;
  /** The entry being edited; leave out to add a new one. */
  entry?: TransactionRow;
  /** Starting values for a new entry. */
  prefill?: Prefill;
  /** After "Save entry" (or "Save changes"). "Save and add another" stays and clears the form. */
  onDone?: () => void;
};

/** One form for adding and editing an entry, laid out like the phone mockup. */
export function EntryForm(props: EntryFormProps) {
  // Remounting the fields after "Save and add another" resets them to their defaults.
  const [generation, setGeneration] = useState(0);
  const [refocus, setRefocus] = useState(false);
  const [extraTags, setExtraTags] = useState<Option[]>([]);
  const { onDone } = props;
  return (
    <EntryFields
      key={generation}
      {...props}
      tags={[...props.tags, ...extraTags.filter((t) => !props.tags.some((p) => p.id === t.id))]}
      onTagCreated={(tag) => setExtraTags((list) => [...list, tag])}
      prefill={generation > 0 ? undefined : props.prefill}
      refocus={refocus}
      onAgain={() => {
        setRefocus(true);
        setGeneration((g) => g + 1);
      }}
      onDone={() => {
        // A new entry's screen can be kept alive by the router, so clear it for next time.
        if (!props.entry) {
          setRefocus(false);
          setGeneration((g) => g + 1);
        }
        onDone?.();
      }}
    />
  );
}

type FormAction = (prev: ActionResult<unknown> | null, formData: FormData) => Promise<ActionResult<unknown>>;

function EntryFields({
  today,
  categories,
  paymentMethods,
  tags,
  people = [],
  suggestions = [],
  defaultPaymentMethodId,
  entry,
  prefill,
  onDone,
  onAgain,
  onTagCreated,
  refocus,
}: EntryFormProps & { onAgain: () => void; onTagCreated: (tag: Option) => void; refocus: boolean }) {
  const editing = !!entry;
  const start = entry ?? prefill;
  const [state, action, pending] = useActionState((editing ? updateTransactionAction : createTransactionAction) as FormAction, null);
  // Which save button was pressed, so the result knows whether to leave or clear the form.
  const [again, setAgain] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);

  const [type, setType] = useState<"expense" | "income">(start?.type ?? "expense");
  const [amount, setAmount] = useState(start ? centsToField(start.amountCents) : "");
  const [title, setTitle] = useState(start?.title ?? "");
  const [categoryId, setCategoryId] = useState(start?.categoryId ?? "");
  const [paymentMethodId, setPaymentMethodId] = useState(start ? (start.paymentMethodId ?? "") : (defaultPaymentMethodId ?? ""));
  const [tagIds, setTagIds] = useState<string[]>(start?.tagIds ?? []);
  const [showExtras, setShowExtras] = useState(!!start?.notes || (start?.tagIds.length ?? 0) > 0);
  const [split, setSplit] = useState<SplitLine[] | null>(null);
  const [payback, setPayback] = useState<PaybackDraft>({ mode: "none" });
  const [filledFrom, setFilledFrom] = useState<TitleSuggestion | null>(null);
  const [titleFocused, setTitleFocused] = useState(false);

  const errors = state && !state.ok ? state.fieldErrors : undefined;
  const id = (name: string) => `${editing ? `edit-${entry.id}` : "add"}-${name}`;
  const totalCents = parseAmountToCents(amount);

  useEffect(() => {
    if (!state?.ok) return;
    toast.success(editing ? "Changes saved" : "Entry saved");
    if (again) onAgain();
    else onDone?.();
    // Only a new result should trigger this, not a later click on the other button.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  useEffect(() => {
    if (refocus) amountRef.current?.focus({ preventScroll: true });
  }, [refocus]);

  const matches = useMemo(() => {
    const q = title.trim().toLowerCase();
    if (editing || q.length < 2) return [];
    const starts = suggestions.filter((s) => s.title.toLowerCase().startsWith(q));
    const contains = suggestions.filter((s) => !s.title.toLowerCase().startsWith(q) && s.title.toLowerCase().includes(q));
    return [...starts, ...contains].filter((s) => s.title.toLowerCase() !== q).slice(0, 5);
  }, [title, suggestions, editing]);

  const applySuggestion = (s: TitleSuggestion) => {
    setTitle(s.title);
    setType(s.type);
    if (categories.some((c) => c.id === s.categoryId)) setCategoryId(s.categoryId);
    if (s.paymentMethodId && paymentMethods.some((p) => p.id === s.paymentMethodId)) setPaymentMethodId(s.paymentMethodId);
    if (!totalCents) setAmount(centsToField(s.amountCents));
    setFilledFrom(s);
  };

  // Typing a title that exactly matches a past one fills it in too.
  const onTitleBlur = () => {
    setTitleFocused(false);
    if (editing || filledFrom) return;
    const exact = suggestions.find((s) => s.title.toLowerCase() === title.trim().toLowerCase());
    if (exact) applySuggestion(exact);
  };

  const categoryName = categories.find((c) => c.id === categoryId)?.name;
  const paymentName = paymentMethods.find((p) => p.id === paymentMethodId)?.name;
  const splitCents = split?.map((l) => ({ categoryId: l.categoryId, amount: parseAmountToCents(l.amount) ?? 0 })) ?? [];
  const paybacks = type === "expense" ? paybackLines(payback, totalCents) : [];

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {editing ? <input type="hidden" name="id" value={entry.id} /> : null}
      {split ? (
        <>
          <input type="hidden" name="splits" value={JSON.stringify(splitCents)} />
          <input type="hidden" name="categoryId" value={split[0]?.categoryId ?? ""} />
        </>
      ) : null}
      {paybacks.length > 0 ? <input type="hidden" name="paybacks" value={JSON.stringify(paybacks)} /> : null}

      <fieldset>
        <legend className="sr-only">Type</legend>
        <div className="flex rounded-full bg-muted p-1">
          {(["expense", "income"] as const).map((t) => (
            <label
              key={t}
              className="flex h-10 flex-1 cursor-pointer items-center justify-center rounded-full text-[15px] font-medium text-muted-foreground has-checked:seg-thumb has-checked:font-semibold has-checked:text-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring"
            >
              <input type="radio" name="type" value={t} checked={type === t} onChange={() => setType(t)} className="sr-only" />
              {t === "expense" ? "Expense" : "Income"}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="py-1 text-center">
        <label htmlFor={id("amount")} className="text-[13px] text-muted-foreground">
          Amount
        </label>
        <MoneyInput
          ref={amountRef}
          id={id("amount")}
          name="amount"
          size="hero"
          value={amount}
          onValueChange={setAmount}
          aria-invalid={!!errors?.amount}
          aria-describedby={errors?.amount ? id("amount-error") : undefined}
        />
        <FieldError id={id("amount-error")} messages={errors?.amount} />
      </div>

      <div>
        <div className="relative">
          <label htmlFor={id("title")} className="pointer-events-none absolute left-4 top-2 text-xs text-muted-foreground">
            What was it?
          </label>
          <input
            id={id("title")}
            name="title"
            maxLength={120}
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setFilledFrom(null);
            }}
            onFocus={() => setTitleFocused(true)}
            onBlur={onTitleBlur}
            placeholder="Trader Joe's"
            autoComplete="off"
            role="combobox"
            aria-expanded={titleFocused && matches.length > 0}
            aria-controls={id("title-suggestions")}
            aria-autocomplete="list"
            aria-invalid={!!errors?.title}
            className="h-14 w-full rounded-2xl border border-input bg-card px-4 pb-2 pt-6 text-base font-medium placeholder:font-normal placeholder:text-muted-foreground/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive"
          />
          {titleFocused && matches.length > 0 ? (
            <ul id={id("title-suggestions")} role="listbox" aria-label="Past entries" className="absolute inset-x-0 top-full z-20 mt-1.5 overflow-hidden rounded-2xl border border-border bg-card py-1 shadow-lg">
              {matches.map((s) => (
                <li key={s.title} role="option" aria-selected={false}>
                  <button
                    type="button"
                    // Pick before the field's blur hides the list.
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      applySuggestion(s);
                      setTitleFocused(false);
                    }}
                    className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-muted"
                  >
                    <span className="truncate font-medium">{s.title}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{categories.find((c) => c.id === s.categoryId)?.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        {filledFrom ? (
          <p className="mx-1 mt-2 text-[13px] leading-snug text-primary-strong" role="status">
            Filled in from your usual {filledFrom.title} entry: {[categories.find((c) => c.id === filledFrom.categoryId)?.name, paymentMethods.find((p) => p.id === filledFrom.paymentMethodId)?.name].filter(Boolean).join(", ")}.
          </p>
        ) : null}
        <FieldError messages={errors?.title} />
      </div>

      <div>
        <div className="divide-y divide-border overflow-hidden rounded-2xl border border-transparent bg-card in-[[role=dialog]]:border-border">
          {split ? (
            <div className={rowClass}>
              <RowBody icon={ShoppingCart} label="Category" display={`Split ${split.length} ways`} chevron={false} />
            </div>
          ) : (
            <SelectRow
              id={id("category")}
              icon={ShoppingCart}
              label="Category"
              name="categoryId"
              value={categoryId}
              onChange={setCategoryId}
              invalid={!!errors?.categoryId}
              display={categoryName ?? <span className="font-normal text-muted-foreground">Choose</span>}
            >
              <option value="" disabled>
                Choose a category
              </option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </SelectRow>
          )}
          <SelectRow
            id={id("payment")}
            icon={CreditCard}
            label="Paid with"
            name="paymentMethodId"
            value={paymentMethodId}
            onChange={setPaymentMethodId}
            display={paymentName ?? <span className="font-normal text-muted-foreground">None</span>}
          >
            <option value="">None</option>
            {paymentMethods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SelectRow>
          <DatePicker name="date" today={today} defaultValue={entry?.date}>
            {(value) => (
              <button type="button" className={rowClass} aria-label={`Date, ${describeDateLong(value, today)}. Change`}>
                <RowBody icon={CalendarDays} label="Date" display={describeDateLong(value, today)} />
              </button>
            )}
          </DatePicker>
          {editing ? null : (
            <button
              type="button"
              className={rowClass}
              aria-expanded={!!split}
              onClick={() => setSplit(split ? null : [newSplitLine(categoryId, amount), newSplitLine()])}
            >
              <RowBody icon={Shapes} label="Split across categories" display={split ? "On" : <span className="font-normal text-muted-foreground">Off</span>} />
            </button>
          )}
          {editing || type !== "expense" ? null : (
            <button
              type="button"
              className={rowClass}
              aria-expanded={payback.mode !== "none"}
              onClick={() => setPayback(payback.mode === "none" ? { mode: "even", ways: 2, names: [] } : payback)}
            >
              <RowBody
                icon={Users}
                label="Paying me back"
                display={payback.mode === "none" ? <span className="font-normal text-muted-foreground">Nobody</span> : describePayback(payback)}
              />
            </button>
          )}
        </div>
        <FieldError messages={errors?.categoryId ?? errors?.date} />
      </div>

      {split ? (
        <div>
          <SplitEditor lines={split} onChange={setSplit} totalCents={totalCents} categories={categories} onCancel={() => setSplit(null)} idPrefix={id("")} />
          <FieldError messages={errors?.splits} />
        </div>
      ) : null}

      {payback.mode !== "none" && type === "expense" ? (
        <div>
          <PaybackEditor draft={payback} onChange={setPayback} totalCents={totalCents} people={people} idPrefix={id("payback")} />
          <FieldError messages={errors?.paybacks} />
        </div>
      ) : null}

      {showExtras ? (
        <div className="flex flex-col gap-4">
          <div>
            <label htmlFor={id("notes")} className="mb-1.5 block text-[13px] text-muted-foreground">
              Notes
            </label>
            <textarea
              id={id("notes")}
              name="notes"
              rows={3}
              maxLength={2000}
              defaultValue={start?.notes}
              className="w-full rounded-2xl border border-input bg-card px-4 py-3 text-[15px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <FieldError messages={errors?.notes} />
          </div>
          <TagPicker tags={tags} selected={tagIds} onChange={setTagIds} onTagCreated={onTagCreated} idPrefix={id("tags")} />
        </div>
      ) : (
        <>
          {tagIds.map((t) => (
            <input key={t} type="hidden" name="tagIds" value={t} />
          ))}
          <button type="button" onClick={() => setShowExtras(true)} className="-ml-1 h-11 self-start px-1 text-sm font-medium text-primary-strong">
            + Notes, tags
          </button>
        </>
      )}

      {state && !state.ok && state.formError ? <FieldError messages={[state.formError]} /> : null}

      <div className="mt-2 flex flex-col gap-2.5">
        <Button type="submit" size="lg" className="w-full" disabled={pending} onClick={() => setAgain(false)}>
          {pending && !again ? "Saving…" : editing ? "Save changes" : "Save entry"}
        </Button>
        {editing ? null : (
          <Button type="submit" variant="secondary" className="h-12 w-full text-[15px]" disabled={pending} onClick={() => setAgain(true)}>
            {pending && again ? "Saving…" : "Save and add another"}
          </Button>
        )}
      </div>
    </form>
  );
}

const rowClass =
  "relative flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[15px] focus-within:bg-muted focus-visible:bg-muted focus-visible:outline-none";

function RowBody({
  icon: Icon,
  label,
  display,
  chevron = true,
}: {
  icon: ComponentType<{ className?: string }>;
  label: string;
  display: ReactNode;
  chevron?: boolean;
}) {
  return (
    <>
      <Icon className="size-[18px] shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="flex-1 text-muted-foreground">{label}</span>
      <span className="truncate font-semibold">{display}</span>
      {chevron ? <ChevronRight className="size-4 shrink-0 text-muted-foreground/70" aria-hidden="true" /> : <span className="w-4" />}
    </>
  );
}

/** A list row whose whole area is a native select, so phones show their own picker. */
function SelectRow({
  id,
  icon,
  label,
  name,
  value,
  onChange,
  display,
  invalid,
  children,
}: {
  id: string;
  icon: ComponentType<{ className?: string }>;
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  display: ReactNode;
  invalid?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={cn(rowClass, invalid && "bg-destructive/5")}>
      <RowBody icon={icon} label={label} display={display} />
      <select
        id={id}
        name={name}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        aria-invalid={invalid || undefined}
        className="absolute inset-0 cursor-pointer appearance-none opacity-0"
      >
        {children}
      </select>
    </div>
  );
}
