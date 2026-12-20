"use client";

import { useTransition } from "react";
import { deleteTransactionAction } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { formatCents } from "@/lib/money";

type Row = {
  id: string;
  type: "income" | "expense";
  date: string;
  title: string;
  amountCents: number;
  categoryName: string;
  paymentMethodName: string | null;
};

export function TransactionList({ rows }: { rows: Row[] }) {
  const [pending, startTransition] = useTransition();
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">No entries yet. Add your first one.</p>;
  return (
    <ul className="divide-y" aria-label="Recent entries">
      {rows.map((row) => (
        <li key={row.id} className="flex items-center gap-3 py-3">
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{row.title}</p>
            <p className="text-xs text-muted-foreground">
              {row.date} · {row.categoryName}
              {row.paymentMethodName ? ` · ${row.paymentMethodName}` : ""}
            </p>
          </div>
          <span className={`tabular-nums font-medium ${row.type === "income" ? "text-income" : ""}`}>
            {row.type === "income" ? "+" : "−"}
            {formatCents(row.amountCents)}
          </span>
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Delete ${row.title}`}
            disabled={pending}
            onClick={() => startTransition(async () => void (await deleteTransactionAction(row.id)))}
          >
            Delete
          </Button>
        </li>
      ))}
    </ul>
  );
}
