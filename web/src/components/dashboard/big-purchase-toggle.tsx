"use client";

import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";

/** "Include big purchases": entries tagged to leave out of spending are counted when it's on. */
export function BigPurchaseToggle({ checked, href }: { checked: boolean; href: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  // Shows the new state straight away while the dashboard reloads.
  const [shown, setShown] = useOptimistic(checked);
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-foreground/80">
      <input
        type="checkbox"
        checked={shown}
        disabled={pending}
        onChange={() =>
          start(() => {
            setShown(!checked);
            router.push(href, { scroll: false });
          })
        }
        className="size-[18px] accent-[var(--primary)]"
      />
      Include big purchases
    </label>
  );
}
