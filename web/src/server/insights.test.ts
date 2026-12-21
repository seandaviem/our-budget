import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { reimbursement, tag } from "@/db/schema";
import type { Db } from "@/db/types";
import { createHousehold, createTestDb } from "@/test/db";
import { createCategory } from "./catalog";
import { cashFlow, categoryBreakdown, firstEntryDate, listOwed, periodSummary, setTagExcluded, setTargets } from "./insights";
import { NotFoundError, type HouseholdContext } from "./scope";
import { createTransaction } from "./transactions";

let db: Db;
let close: () => Promise<void>;
let h: HouseholdContext;
let other: HouseholdContext;
let food: string;
let home: string;
let pay: string;
let bigTag: string;

const entry = (date: string, amount: number, categoryId: string, extra: object = {}) => ({
  type: "expense" as const,
  date,
  title: "x",
  notes: "",
  amount,
  categoryId,
  paymentMethodId: null,
  tagIds: [] as string[],
  ...extra,
});

beforeAll(async () => {
  ({ db, close } = await createTestDb());
  h = await createHousehold(db);
  other = await createHousehold(db);
  food = (await createCategory(db, h, { name: "Food", icon: "x", parentId: null })).id;
  home = (await createCategory(db, h, { name: "Home", icon: "x", parentId: null })).id;
  pay = (await createCategory(db, h, { name: "Salary", icon: "x", parentId: null })).id;
  [{ id: bigTag }] = await db.insert(tag).values({ householdId: h.householdId, name: "Big purchase", excludeFromSpending: true }).returning();

  // A year of $300 food, then $450 in December 2026, plus a $2,000 couch tagged as a big purchase.
  for (let m = 1; m <= 12; m++) {
    const mm = String(m).padStart(2, "0");
    await createTransaction(db, h, entry(`2025-${mm === "12" ? "12" : mm}-10`, 30000, food));
    await createTransaction(db, h, entry(`2025-${mm}-01`, 500000, pay, { type: "income" }));
  }
  for (let m = 1; m <= 11; m++) await createTransaction(db, h, entry(`2026-${String(m).padStart(2, "0")}-10`, 30000, food));
  await createTransaction(db, h, entry("2026-12-05", 45000, food));
  await createTransaction(db, h, entry("2026-12-06", 200000, home, { tagIds: [bigTag] }));
  await createTransaction(db, h, entry("2026-12-01", 520000, pay, { type: "income" }));
});

afterAll(async () => close());

describe("periodSummary", () => {
  it("leaves big purchases out unless asked, and reports them either way", async () => {
    expect(await periodSummary(db, h, "2026-12-01", "2026-12-31")).toEqual({ incomeCents: 520000, expenseCents: 45000, netCents: 475000, bigPurchaseCents: 200000 });
    expect((await periodSummary(db, h, "2026-12-01", "2026-12-31", { includeExcluded: true })).expenseCents).toBe(245000);
    expect((await periodSummary(db, other, "2026-12-01", "2026-12-31")).expenseCents).toBe(0);
  });
});

describe("cashFlow", () => {
  it("buckets by month with empty months filled in", async () => {
    const flow = await cashFlow(db, h, "2026-10-01", "2027-01-31", { grain: "month" });
    expect(flow.map((p) => p.key)).toEqual(["2026-10", "2026-11", "2026-12", "2027-01"]);
    expect(flow[2]).toEqual({ key: "2026-12", incomeCents: 520000, expenseCents: 45000 });
    expect(flow[3]).toEqual({ key: "2027-01", incomeCents: 0, expenseCents: 0 });
  });

  it("buckets by year", async () => {
    const flow = await cashFlow(db, h, "2025-01-01", "2026-12-31", { grain: "year", includeExcluded: true });
    expect(flow).toEqual([
      { key: "2025", incomeCents: 6000000, expenseCents: 360000 },
      { key: "2026", incomeCents: 520000, expenseCents: 330000 + 45000 + 200000 },
    ]);
  });
});

describe("categoryBreakdown", () => {
  it("compares the month with targets and the 12-month average", async () => {
    await setTargets(db, h, [{ categoryId: food, amountCents: 40000 }]);
    const rows = await categoryBreakdown(db, h, { from: "2026-12-01", to: "2026-12-31", anchorMonth: "2026-12-01" });
    const f = rows.find((r) => r.categoryId === food)!;
    expect(f).toMatchObject({ spentCents: 45000, targetCents: 40000, averageCents: 30000, thisMonthCents: 45000 });
    expect(f.sparkline).toEqual([30000, 30000, 30000, 30000, 30000, 45000]);
    // The couch is a big purchase, so Home only shows when it's included.
    expect(rows.some((r) => r.categoryId === home)).toBe(false);
    const withBig = await categoryBreakdown(db, h, { from: "2026-12-01", to: "2026-12-31", anchorMonth: "2026-12-01", includeExcluded: true });
    expect(withBig.find((r) => r.categoryId === home)?.spentCents).toBe(200000);
    // Income categories never show as spending.
    expect(rows.some((r) => r.categoryId === pay)).toBe(false);
  });

  it("averages a newer household over the months it has", async () => {
    const x = await createHousehold(db);
    const c = (await createCategory(db, x, { name: "Food", icon: "x", parentId: null })).id;
    await createTransaction(db, x, entry("2026-10-03", 20000, c));
    await createTransaction(db, x, entry("2026-11-03", 40000, c));
    const [row] = await categoryBreakdown(db, x, { from: "2026-12-01", to: "2026-12-31", anchorMonth: "2026-12-01" });
    expect(row.averageCents).toBe(30000);
  });

  it("updates and clears targets, only within the household", async () => {
    await setTargets(db, h, [{ categoryId: food, amountCents: 42000 }]);
    let [row] = (await categoryBreakdown(db, h, { from: "2026-12-01", to: "2026-12-31", anchorMonth: "2026-12-01" })).filter((r) => r.categoryId === food);
    expect(row.targetCents).toBe(42000);
    await setTargets(db, h, [{ categoryId: food, amountCents: null }]);
    [row] = (await categoryBreakdown(db, h, { from: "2026-12-01", to: "2026-12-31", anchorMonth: "2026-12-01" })).filter((r) => r.categoryId === food);
    expect(row.targetCents).toBeNull();
    await expect(setTargets(db, other, [{ categoryId: food, amountCents: 100 }])).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("owed and tags", () => {
  it("lists expected paybacks with the purchase and person", async () => {
    await createTransaction(db, h, entry("2026-12-12", 9000, food, { title: "Dinner", paybacks: [{ amount: 3000, personName: "Alex", status: "expected" }] }));
    const owed = await listOwed(db, h);
    expect(owed).toEqual([expect.objectContaining({ amountCents: 3000, personName: "Alex", title: "Dinner", date: "2026-12-12" })]);
    expect(await listOwed(db, other)).toEqual([]);
    await db.update(reimbursement).set({ status: "received" });
    expect(await listOwed(db, h)).toEqual([]);
  });

  it("can stop leaving a tag out of spending", async () => {
    await setTagExcluded(db, h, bigTag, false);
    expect((await periodSummary(db, h, "2026-12-01", "2026-12-31")).bigPurchaseCents).toBe(0);
    await expect(setTagExcluded(db, other, bigTag, true)).rejects.toBeInstanceOf(NotFoundError);
    await setTagExcluded(db, h, bigTag, true);
  });

  it("finds the first entry", async () => {
    expect(await firstEntryDate(db, h)).toBe("2025-01-01");
    expect(await firstEntryDate(db, other)).toBeNull();
  });
});
