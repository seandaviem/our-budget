"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { setTagExcludedAction } from "@/app/actions";

type TagRow = { id: string; name: string; excludeFromSpending: boolean };

/** Which tags keep entries out of monthly spending (the dashboard's "big purchases"). */
export function TagSettings({ tags }: { tags: TagRow[] }) {
  const [pending, start] = useTransition();
  if (tags.length === 0) return <p className="text-sm text-muted-foreground">No tags yet. Add one from &ldquo;+ Notes, tags&rdquo; when you log an entry.</p>;
  return (
    <ul className="divide-y divide-border" aria-label="Tags">
      {tags.map((t) => (
        <li key={t.id}>
          <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3 text-[15px]">
            <span>{t.name}</span>
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              Leave out of spending
              <input
                type="checkbox"
                checked={t.excludeFromSpending}
                disabled={pending}
                aria-label={`Leave ${t.name} out of spending`}
                onChange={(e) =>
                  start(async () => {
                    const result = await setTagExcludedAction(t.id, e.target.checked);
                    if (!result.ok) toast.error(result.formError ?? "Couldn't update that tag.");
                  })
                }
                className="size-[18px] accent-[var(--primary)]"
              />
            </span>
          </label>
        </li>
      ))}
    </ul>
  );
}
