"use client";

import { Check, Plus } from "lucide-react";
import { useState, useTransition } from "react";
import { createTagAction } from "@/app/actions";
import type { Option } from "./entry-form";

/** Tags as toggle chips, plus a box to add a new one. Submits each chosen tag as `tagIds`. */
export function TagPicker({
  tags,
  selected,
  onChange,
  onTagCreated,
  idPrefix,
}: {
  tags: Option[];
  selected: string[];
  onChange: (ids: string[]) => void;
  onTagCreated: (tag: Option) => void;
  idPrefix: string;
}) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter((t) => t !== id) : [...selected, id]);
  const add = () =>
    start(async () => {
      const result = await createTagAction(draft);
      if (!result.ok) {
        setError(result.formError ?? "Couldn't add that tag.");
        return;
      }
      setError(null);
      setDraft("");
      onTagCreated(result.data);
      if (!selected.includes(result.data.id)) onChange([...selected, result.data.id]);
    });

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1.5 text-[13px] text-muted-foreground">Tags</legend>
      {selected.map((id) => (
        <input key={id} type="hidden" name="tagIds" value={id} />
      ))}
      {tags.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {tags.map((tag) => (
            <button
              key={tag.id}
              type="button"
              aria-pressed={selected.includes(tag.id)}
              onClick={() => toggle(tag.id)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-input bg-card px-3.5 text-sm aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary-strong"
            >
              {selected.includes(tag.id) ? <Check className="size-3.5" aria-hidden="true" /> : null}
              {tag.name}
            </button>
          ))}
        </div>
      ) : null}
      <div className="flex gap-2">
        <input
          id={`${idPrefix}-new-tag`}
          aria-label="New tag"
          placeholder="New tag"
          value={draft}
          maxLength={40}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (draft.trim()) add();
            }
          }}
          className="h-10 min-w-0 flex-1 rounded-full border border-input bg-card px-4 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <button
          type="button"
          onClick={add}
          disabled={pending || !draft.trim()}
          className="inline-flex h-10 items-center gap-1 rounded-full border border-input bg-card px-3.5 text-sm font-medium disabled:opacity-40"
        >
          <Plus className="size-4" aria-hidden="true" />
          Add tag
        </button>
      </div>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
