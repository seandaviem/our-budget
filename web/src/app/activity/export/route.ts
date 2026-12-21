import type { NextRequest } from "next/server";
import { db } from "@/db/client";
import { centsToDecimal, csvRow } from "@/lib/csv";
import { todayIn } from "@/lib/dates";
import { parseFilters } from "@/lib/filters";
import { requireHousehold } from "@/server/session";
import { listTags, listTransactions } from "@/server/transactions";

/** Downloads the entries Activity is showing (same filters) as a CSV file. */
export async function GET(request: NextRequest) {
  const ctx = await requireHousehold();
  const filters = parseFilters(request.nextUrl.searchParams);
  const [rows, tags] = await Promise.all([listTransactions(db, ctx, { ...filters, limit: 50_000 }), listTags(db, ctx)]);
  const tagName = new Map(tags.map((t) => [t.id, t.name]));

  const lines = [
    csvRow(["Date", "Type", "Title", "Amount", "Category", "Card", "Tags", "Notes", "Paid back", "Still owed", "Split"]),
    ...rows.map((r) =>
      csvRow([
        r.date,
        r.type === "income" ? "Income" : "Expense",
        r.title,
        centsToDecimal(r.amountCents),
        r.categoryName,
        r.paymentMethodName ?? "",
        r.tagIds.map((id) => tagName.get(id) ?? "").filter(Boolean).join("; "),
        r.notes,
        r.reimbursedCents ? centsToDecimal(r.reimbursedCents) : "",
        r.expectedCents ? centsToDecimal(r.expectedCents) : "",
        r.splitGroupId ? "Yes" : "",
      ]),
    ),
  ];
  // A byte-order mark so Excel reads accents and symbols correctly.
  const body = `\uFEFF${lines.join("\r\n")}\r\n`;
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="budget-entries-${todayIn()}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
