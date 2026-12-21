"use client";

import { CreditCard } from "lucide-react";
import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";

/** "All cards" or one card: narrows every figure on the page to that card. */
export function CardFilter({ value, options }: { value: string; options: { id: string; name: string; href: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [shown, setShown] = useOptimistic(value);
  return (
    <label className="relative flex h-11 items-center gap-2 rounded-full border border-input bg-card pl-3.5 pr-2 text-sm focus-within:ring-2 focus-within:ring-ring" aria-busy={pending}>
      <CreditCard className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <select
        aria-label="Filter by card"
        value={shown}
        onChange={(e) => {
          const next = options.find((o) => o.id === e.target.value);
          if (!next) return;
          start(() => {
            setShown(next.id);
            router.push(next.href, { scroll: false });
          });
        }}
        className="h-full max-w-44 cursor-pointer appearance-none bg-transparent pr-5 font-medium focus-visible:outline-none"
      >
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
      <svg className="pointer-events-none absolute right-3 size-3 text-muted-foreground" viewBox="0 0 12 12" aria-hidden="true">
        <path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </label>
  );
}
