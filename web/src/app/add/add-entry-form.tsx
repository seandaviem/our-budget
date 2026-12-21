"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { EntryForm, type Option } from "@/components/entries/entry-form";

export function AddEntryForm(props: { today: string; categories: Option[]; paymentMethods: Option[] }) {
  const router = useRouter();
  const done = useCallback(() => router.push("/dashboard"), [router]);
  return <EntryForm {...props} onDone={done} />;
}
