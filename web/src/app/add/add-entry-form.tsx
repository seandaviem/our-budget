"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { EntryForm, type EntryFormProps } from "@/components/entries/entry-form";

export function AddEntryForm(props: Omit<EntryFormProps, "onDone" | "entry">) {
  const router = useRouter();
  const done = useCallback(() => router.push("/dashboard"), [router]);
  return <EntryForm {...props} onDone={done} />;
}
