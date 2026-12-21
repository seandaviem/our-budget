import { X } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/db/client";
import { todayIn } from "@/lib/dates";
import { listCategories, listPaymentMethods } from "@/server/catalog";
import { requireHousehold } from "@/server/session";
import { AddEntryForm } from "./add-entry-form";

export const metadata: Metadata = { title: "New entry" };

async function Form() {
  const ctx = await requireHousehold();
  const [categories, paymentMethods] = await Promise.all([listCategories(db, ctx), listPaymentMethods(db, ctx)]);
  return <AddEntryForm today={todayIn()} categories={categories} paymentMethods={paymentMethods} />;
}

/** Phone-first add screen: full screen on a phone, a centred card on a computer. */
export default function AddEntryPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pb-6 pt-[calc(1.25rem+env(safe-area-inset-top))] sm:my-10 sm:flex-none sm:frost-card sm:p-6">
      <div className="mb-3.5 flex items-center justify-between">
        <Link href="/dashboard" aria-label="Close" className="grid size-11 place-items-center rounded-full bg-card/80 text-muted-foreground hover:text-foreground">
          <X className="size-5" aria-hidden="true" />
        </Link>
        <h1 className="text-[17px] font-semibold">New entry</h1>
        <div className="size-11" aria-hidden="true" />
      </div>
      <Suspense fallback={<p className="text-center text-sm text-muted-foreground">Loading…</p>}>
        <Form />
      </Suspense>
    </main>
  );
}
