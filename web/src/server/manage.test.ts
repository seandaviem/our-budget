import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { budgetTarget, tag } from "@/db/schema";
import type { Db } from "@/db/types";
import { createHousehold, createTestDb } from "@/test/db";
import {
  createCategory,
  createPaymentMethod,
  listCatalogForSettings,
  listCategories,
  listPaymentMethods,
  mergeCatalogItems,
  renameCatalogItem,
  reorderCatalog,
  setCatalogArchived,
} from "./catalog";
import { createRecurringRule, listRecurringRules } from "./recurring";
import { NotFoundError, type HouseholdContext } from "./scope";
import { createTransaction, listTransactions, summarizeTransactions } from "./transactions";

let db: Db;
let close: () => Promise<void>;
let h: HouseholdContext;
let other: HouseholdContext;

const entry = (title: string, date: string, amount: number, categoryId: string, extra: object = {}) => ({
  type: "expense" as const,
  date,
  title,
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
});
afterAll(async () => close());

describe("search and filters", () => {
  it("finds entries by words, type, category, card, tag, dates and paybacks", async () => {
    const food = (await createCategory(db, h, { name: "Food", icon: "x", parentId: null })).id;
    const pay = (await createCategory(db, h, { name: "Pay", icon: "x", parentId: null })).id;
    const visa = (await createPaymentMethod(db, h, { name: "Visa", icon: "x" })).id;
    const [{ id: trip }] = await db.insert(tag).values({ householdId: h.householdId, name: "Trip" }).returning();
    await createTransaction(db, h, entry("Sushi Ko", "2026-03-02", 4000, food, { notes: "with Jenn", paymentMethodId: visa, tagIds: [trip] }));
    await createTransaction(db, h, entry("Groceries", "2026-03-10", 9000, food, { paybacks: [{ amount: 3000, personName: "Alex", status: "expected" }] }));
    await createTransaction(db, h, entry("Paycheck", "2026-03-15", 500000, pay, { type: "income" }));
    await createTransaction(db, h, entry("100%_off coupon", "2026-04-01", 100, food));
    await createTransaction(db, other, entry("Sushi elsewhere", "2026-03-02", 100, (await createCategory(db, other, { name: "F", icon: "x", parentId: null })).id));

    const titles = async (f: Parameters<typeof listTransactions>[2]) => (await listTransactions(db, h, f)).map((r) => r.title);
    expect(await titles({ q: "sushi" })).toEqual(["Sushi Ko"]);
    expect(await titles({ q: "JENN" })).toEqual(["Sushi Ko"]);
    expect(await titles({ q: "100%_" })).toEqual(["100%_off coupon"]);
    expect(await titles({ q: "%" })).toEqual(["100%_off coupon"]);
    expect(await titles({ type: "income" })).toEqual(["Paycheck"]);
    expect(await titles({ categoryId: food, from: "2026-03-01", to: "2026-03-31" })).toEqual(["Groceries", "Sushi Ko"]);
    expect(await titles({ paymentMethodId: visa })).toEqual(["Sushi Ko"]);
    expect(await titles({ tagId: trip })).toEqual(["Sushi Ko"]);
    expect(await titles({ owed: true })).toEqual(["Groceries"]);
    expect(await titles({ limit: 2, offset: 1 })).toEqual(["Paycheck", "Groceries"]);

    expect(await summarizeTransactions(db, h, { from: "2026-03-01", to: "2026-03-31" })).toEqual({ count: 3, spentCents: 13000, incomeCents: 500000 });
    expect(await summarizeTransactions(db, other, {})).toMatchObject({ count: 1 });
  });
});

describe("managing categories and cards", () => {
  it("renames, reorders, archives and unarchives, only in its own household", async () => {
    const a = (await createCategory(db, h, { name: "A", icon: "x", parentId: null })).id;
    const b = (await createCategory(db, h, { name: "B", icon: "x", parentId: null })).id;
    await renameCatalogItem(db, h, "category", a, "Alpha");
    await expect(renameCatalogItem(db, other, "category", a, "Nope")).rejects.toBeInstanceOf(NotFoundError);

    const ids = (await listCategories(db, h)).map((c) => c.id);
    expect(ids.slice(-2)).toEqual([a, b]); // new ones go to the end
    await reorderCatalog(db, h, "category", [b, ...ids.filter((id) => id !== b)]);
    expect((await listCategories(db, h))[0].id).toBe(b);

    await setCatalogArchived(db, h, "category", b, true);
    expect((await listCategories(db, h)).map((c) => c.id)).not.toContain(b);
    const settings = await listCatalogForSettings(db, h, "category");
    expect(settings.at(-1)).toMatchObject({ id: b, archived: true });
    await setCatalogArchived(db, h, "category", b, false);
    expect((await listCategories(db, h)).map((c) => c.id)).toContain(b);
    await expect(setCatalogArchived(db, other, "category", b, true)).rejects.toBeInstanceOf(NotFoundError);

    const c1 = (await createPaymentMethod(db, h, { name: "Zeta", icon: "x" })).id;
    const c2 = (await createPaymentMethod(db, h, { name: "Amex", icon: "x" })).id;
    await reorderCatalog(db, h, "card", [c2, c1]);
    const cards = (await listPaymentMethods(db, h)).map((c) => c.id);
    expect(cards.indexOf(c2)).toBeLessThan(cards.indexOf(c1));
  });

  it("merges a category: entries, recurring items and the target move, the old one is archived", async () => {
    const from = (await createCategory(db, h, { name: "Dining", icon: "x", parentId: null })).id;
    const into = (await createCategory(db, h, { name: "Restaurants", icon: "x", parentId: null })).id;
    const child = (await createCategory(db, h, { name: "Coffee", icon: "x", parentId: from })).id;
    await createTransaction(db, h, entry("Dinner", "2026-05-01", 5000, from));
    await createTransaction(db, h, entry("Lunch", "2026-05-02", 2000, from));
    await createRecurringRule(db, h, { title: "Meal kit", type: "expense", amount: 6000, categoryId: from, paymentMethodId: null, cadence: "weekly", interval: 1, startDate: "2026-06-01", endDate: null, amountVaries: false });
    await db.insert(budgetTarget).values({ householdId: h.householdId, categoryId: from, amountCents: 40000 });

    expect((await listCatalogForSettings(db, h, "category")).find((c) => c.id === from)?.entries).toBe(2);
    expect(await mergeCatalogItems(db, h, "category", from, into)).toEqual({ moved: 2 });
    expect((await listCatalogForSettings(db, h, "category")).find((c) => c.id === into)?.entries).toBe(2);
    expect((await listTransactions(db, h, { categoryId: into })).map((r) => r.title).sort()).toEqual(["Dinner", "Lunch"]);
    expect((await listRecurringRules(db, h)).find((r) => r.title === "Meal kit")?.categoryId).toBe(into);
    const targets = await db.select().from(budgetTarget);
    expect(targets.filter((t) => t.categoryId === into)).toHaveLength(1);
    expect(targets.filter((t) => t.categoryId === from)).toHaveLength(0);
    const all = await listCategories(db, h, { includeArchived: true });
    expect(all.find((c) => c.id === from)?.archivedAt).not.toBeNull();
    expect(all.find((c) => c.id === child)?.parentId).toBe(into);

    await expect(mergeCatalogItems(db, other, "category", into, child)).rejects.toBeInstanceOf(NotFoundError);
    await expect(mergeCatalogItems(db, h, "category", into, into)).rejects.toThrow();
  });

  it("merges a card", async () => {
    const food = (await createCategory(db, h, { name: "Food2", icon: "x", parentId: null })).id;
    const old = (await createPaymentMethod(db, h, { name: "Old Visa", icon: "x" })).id;
    const fresh = (await createPaymentMethod(db, h, { name: "New Visa", icon: "x" })).id;
    await createTransaction(db, h, entry("Gas", "2026-05-03", 4000, food, { paymentMethodId: old }));
    expect((await listCatalogForSettings(db, h, "card")).find((c) => c.id === old)?.entries).toBe(1);
    expect(await mergeCatalogItems(db, h, "card", old, fresh)).toEqual({ moved: 1 });
    expect((await listTransactions(db, h, { paymentMethodId: fresh })).map((r) => r.title)).toEqual(["Gas"]);
    expect((await listPaymentMethods(db, h)).map((c) => c.id)).not.toContain(old);
  });
});
