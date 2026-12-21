import { describe, expect, it } from "vitest";
import { applyCell, type BulkRow, isBlankRow, matchOption, parseLooseDate, splitPasted } from "./bulk";

const row: BulkRow = { key: "1", date: "2026-12-20", title: "", amount: "", type: "expense", categoryId: "", paymentMethodId: "", notes: "" };
const ctx = {
  today: "2026-12-20",
  categories: [
    { id: "c1", name: "Groceries" },
    { id: "c2", name: "Dining out" },
  ],
  paymentMethods: [{ id: "p1", name: "Visa" }],
};

describe("bulk entry", () => {
  it("splits spreadsheet text into cells", () => {
    expect(splitPasted("a\tb\r\nc\td\n\n")).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
    expect(splitPasted("one")).toEqual([["one"]]);
  });

  it("reads loose dates", () => {
    expect(parseLooseDate("2026-03-04", ctx.today)).toBe("2026-03-04");
    expect(parseLooseDate("3/4/2026", ctx.today)).toBe("2026-03-04");
    expect(parseLooseDate("3/4/25", ctx.today)).toBe("2025-03-04");
    expect(parseLooseDate("12/1", ctx.today)).toBe("2026-12-01");
    expect(parseLooseDate("2/30/2026", ctx.today)).toBeNull();
    expect(parseLooseDate("soon", ctx.today)).toBeNull();
  });

  it("matches options by name or the start of one", () => {
    expect(matchOption(" groceries ", ctx.categories)).toBe("c1");
    expect(matchOption("dining", ctx.categories)).toBe("c2");
    expect(matchOption("Rent", ctx.categories)).toBeNull();
  });

  it("applies pasted cells", () => {
    expect(applyCell(row, "date", "1/2/2026", ctx).date).toBe("2026-01-02");
    expect(applyCell(row, "date", "nope", ctx).date).toBe(row.date);
    expect(applyCell(row, "amount", "-$1,200.50", ctx)).toMatchObject({ amount: "$1,200.50", type: "expense" });
    expect(applyCell(row, "type", "Income", ctx).type).toBe("income");
    expect(applyCell(row, "categoryId", "Dining Out", ctx).categoryId).toBe("c2");
    expect(applyCell(row, "categoryId", "Unknown", ctx).categoryId).toBe("");
    expect(applyCell(row, "paymentMethodId", "visa", ctx).paymentMethodId).toBe("p1");
    expect(applyCell(row, "title", "Sushi", ctx).title).toBe("Sushi");
  });

  it("knows a blank row", () => {
    expect(isBlankRow(row)).toBe(true);
    expect(isBlankRow({ ...row, amount: "4" })).toBe(false);
  });
});
