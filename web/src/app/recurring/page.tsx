import type { Metadata } from "next";
import { Suspense } from "react";
import { AppHeader } from "@/components/app/app-header";
import { DueReview } from "@/components/recurring/due-review";
import { RuleList } from "@/components/recurring/rule-list";
import { Card, CardContent } from "@/components/ui/card";
import { describeDate } from "@/lib/describe-date";
import { db } from "@/db/client";
import { todayIn } from "@/lib/dates";
import { formatCents } from "@/lib/money";
import { isComingUp } from "@/lib/recurring";
import { listCategories, listPaymentMethods } from "@/server/catalog";
import { listRecurringRules } from "@/server/recurring";
import { requireHousehold } from "@/server/session";

export const metadata: Metadata = { title: "Recurring" };

async function Recurring() {
  const ctx = await requireHousehold();
  const today = todayIn();
  const [rules, categories, paymentMethods] = await Promise.all([listRecurringRules(db, ctx), listCategories(db, ctx), listPaymentMethods(db, ctx)]);
  const live = rules.filter((r) => r.active && !(r.endDate && r.nextDueDate > r.endDate));
  const due = live.filter((r) => r.nextDueDate <= today);
  const upcoming = live.filter((r) => isComingUp(r.nextDueDate, today));

  return (
    <div className="flex flex-col gap-5">
      <section aria-labelledby="due-heading" className="flex flex-col gap-3">
        <h2 id="due-heading" className="text-lg font-semibold">
          Ready to log
        </h2>
        {due.length > 0 ? (
          <>
            <p className="text-sm text-muted-foreground">
              {due.length === 1 ? "1 payment has" : `${due.length} payments have`} come due. Check each amount, then log or skip it.
            </p>
            <DueReview rules={due} today={today} />
          </>
        ) : (
          <p className="frost-card p-4 text-sm text-muted-foreground">You&apos;re all caught up. Nothing is waiting to be logged.</p>
        )}
      </section>

      {upcoming.length > 0 ? (
        <section aria-labelledby="upcoming-heading">
          <h2 id="upcoming-heading" className="px-1 pb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Coming up
          </h2>
          <ul className="flex flex-col gap-2 px-1">
            {upcoming.map((r) => (
              <li key={r.id} className="flex justify-between gap-3 text-sm">
                <span className="truncate">
                  {r.title} · {describeDate(r.nextDueDate, today)}
                </span>
                <span className="tabular-nums">{formatCents(r.amountCents)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <Card>
        <CardContent className="pt-5">
          <h2 className="pb-1 text-lg font-semibold">All recurring</h2>
          <RuleList rules={rules} today={today} categories={categories} paymentMethods={paymentMethods} />
        </CardContent>
      </Card>
    </div>
  );
}

export default function RecurringPage() {
  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-xl flex-1 space-y-4 p-4 sm:p-6">
        <h1 className="text-xl font-semibold">Recurring</h1>
        <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
          <Recurring />
        </Suspense>
      </main>
    </>
  );
}
