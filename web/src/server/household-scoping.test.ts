import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { category, member, transaction } from "@/db/schema";
import type { Db } from "@/db/types";
import { createHousehold, createTestDb } from "@/test/db";
import { createCategory, createPaymentMethod, listCategories } from "./catalog";
import { resolveHousehold } from "./households";
import type { HouseholdContext } from "./scope";
import { NotFoundError } from "./scope";
import { createTransaction, deleteTransaction, getTransaction, listTransactions, monthSummary, updateTransaction } from "./transactions";

let db: Db;
let close: () => Promise<void>;
let a: HouseholdContext;
let b: HouseholdContext;
let aCategory: string;
let bCategory: string;
let aCard: string;

const entry = (categoryId: string, extra: Partial<Parameters<typeof createTransaction>[2]> = {}) => ({
  type: "expense" as const,
  date: "2026-12-05",
  title: "Groceries",
  notes: "",
  amount: 5420,
  categoryId,
  paymentMethodId: null,
  tagIds: [],
  ...extra,
});

beforeAll(async () => {
  ({ db, close } = await createTestDb());
  a = await createHousehold(db, "A");
  b = await createHousehold(db, "B");
  aCategory = (await createCategory(db, a, { name: "Food", icon: "receipt", parentId: null })).id;
  bCategory = (await createCategory(db, b, { name: "Food", icon: "receipt", parentId: null })).id;
  aCard = (await createPaymentMethod(db, a, { name: "Visa", icon: "credit-card" })).id;
});

afterAll(async () => close());

describe("resolveHousehold", () => {
  it("returns the active household when the user is a member", async () => {
    expect(await resolveHousehold(db, a.userId, a.householdId)).toEqual(a);
  });

  it("ignores an active household the user doesn't belong to", async () => {
    // A forged or stale session value falls back to the user's own household.
    expect(await resolveHousehold(db, a.userId, b.householdId)).toEqual(a);
  });

  it("returns null for a user with no household", async () => {
    const lonely = await createHousehold(db, "Temp");
    await db.delete(member).where(eq(member.userId, lonely.userId));
    expect(await resolveHousehold(db, lonely.userId, lonely.householdId)).toBeNull();
  });
});

describe("household isolation", () => {
  it("lists only the caller's rows", async () => {
    await createTransaction(db, a, entry(aCategory, { title: "A's groceries" }));
    await createTransaction(db, b, entry(bCategory, { title: "B's groceries" }));
    const aRows = await listTransactions(db, a);
    expect(aRows.map((r) => r.title)).toEqual(["A's groceries"]);
    expect((await listCategories(db, a)).map((c) => c.id)).toEqual([aCategory]);
  });

  it("records who logged an entry", async () => {
    const { id } = await createTransaction(db, a, entry(aCategory, { paymentMethodId: aCard }));
    const [row] = await db.select().from(transaction).where(eq(transaction.id, id));
    expect(row).toMatchObject({ createdBy: a.userId, householdId: a.householdId, amountCents: 5420 });
  });

  it("refuses to file an entry under another household's category", async () => {
    await expect(createTransaction(db, a, entry(bCategory))).rejects.toBeInstanceOf(NotFoundError);
  });

  it("refuses another household's category even when written directly to the database", async () => {
    // The composite foreign key holds even if app code forgets a check.
    await expect(
      db.insert(transaction).values({ householdId: a.householdId, type: "expense", date: "2026-12-01", title: "x", amountCents: 1, categoryId: bCategory }),
    ).rejects.toThrow();
  });

  it("can't read, edit or delete another household's entry", async () => {
    const { id } = await createTransaction(db, b, entry(bCategory, { title: "Private" }));
    expect(await getTransaction(db, a, id)).toBeNull();
    await expect(updateTransaction(db, a, { ...entry(aCategory), id })).rejects.toBeInstanceOf(NotFoundError);
    await expect(deleteTransaction(db, a, id)).rejects.toBeInstanceOf(NotFoundError);
    expect((await getTransaction(db, b, id))?.title).toBe("Private");
  });

  it("rejects a parent category from another household", async () => {
    await expect(createCategory(db, a, { name: "Sub", icon: "receipt", parentId: bCategory })).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("database rules", () => {
  it("rejects zero or negative amounts", async () => {
    await expect(
      db.insert(transaction).values({ householdId: a.householdId, type: "expense", date: "2026-12-01", title: "x", amountCents: 0, categoryId: aCategory }),
    ).rejects.toThrow();
  });

  it("won't delete a category that entries still use", async () => {
    await expect(db.delete(category).where(eq(category.id, aCategory))).rejects.toThrow();
  });
});

describe("monthSummary", () => {
  it("totals income and spending for one household and month, to the cent", async () => {
    const h = await createHousehold(db, "Summary");
    const cat = (await createCategory(db, h, { name: "Misc", icon: "receipt", parentId: null })).id;
    await createTransaction(db, h, entry(cat, { type: "income", amount: 300000, date: "2026-11-30" }));
    await createTransaction(db, h, entry(cat, { type: "income", amount: 100001, date: "2026-12-01" }));
    await createTransaction(db, h, entry(cat, { amount: 1999, date: "2026-12-15" }));
    await createTransaction(db, h, entry(cat, { amount: 1, date: "2026-12-31" }));
    expect(await monthSummary(db, h, "2026-12-10")).toMatchObject({ incomeCents: 100001, expenseCents: 2000, netCents: 98001 });
  });
});
