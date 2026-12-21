import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/db/types";
import { transactionInput } from "@/lib/validation/schemas";
import { createHousehold, createTestDb } from "@/test/db";
import { archiveCategory, createCategory, createPaymentMethod } from "./catalog";
import type { HouseholdContext } from "./scope";
import {
  createTag,
  createTransaction,
  deletePayback,
  lastPaymentMethodId,
  listPeople,
  listTransactions,
  owedToYou,
  setPaybackStatus,
  titleSuggestions,
} from "./transactions";

let db: Db;
let close: () => Promise<void>;
let a: HouseholdContext;
let b: HouseholdContext;
let groceries: string;
let household: string;
let card: string;

const base = { type: "expense" as const, notes: "", paymentMethodId: null, tagIds: [] as string[] };

beforeAll(async () => {
  ({ db, close } = await createTestDb());
  a = await createHousehold(db, "A");
  b = await createHousehold(db, "B");
  groceries = (await createCategory(db, a, { name: "Groceries", icon: "cart", parentId: null })).id;
  household = (await createCategory(db, a, { name: "Household", icon: "home", parentId: null })).id;
  card = (await createPaymentMethod(db, a, { name: "Visa", icon: "credit-card" })).id;
});

afterAll(async () => close());

describe("splits", () => {
  it("saves one row per part, sharing a split group, with tags on every part", async () => {
    const tag = await createTag(db, a, "Costco");
    await createTransaction(db, a, {
      ...base,
      date: "2026-12-01",
      title: "Costco run",
      amount: 15000,
      categoryId: groceries,
      tagIds: [tag.id],
      splits: [
        { categoryId: groceries, amount: 10000 },
        { categoryId: household, amount: 5000 },
      ],
    });
    const parts = (await listTransactions(db, a)).filter((r) => r.title === "Costco run");
    expect(parts).toHaveLength(2);
    expect(new Set(parts.map((p) => p.splitGroupId)).size).toBe(1);
    expect(parts[0].splitGroupId).not.toBeNull();
    expect(parts.map((p) => p.amountCents).sort()).toEqual([10000, 5000].sort());
    expect(parts.every((p) => p.tagIds.includes(tag.id))).toBe(true);
  });

  it("rejects parts that don't add up, a single part, and paybacks on income", () => {
    const entry = { ...base, date: "2026-12-01", title: "X", amount: "100.00", categoryId: groceries };
    const bad = (extra: object) => transactionInput.safeParse({ ...entry, ...extra }).success;
    expect(bad({ splits: JSON.stringify([{ categoryId: groceries, amount: "60.00" }, { categoryId: household, amount: "30.00" }]) })).toBe(false);
    expect(bad({ splits: JSON.stringify([{ categoryId: groceries, amount: "100.00" }]) })).toBe(false);
    expect(bad({ type: "income", paybacks: JSON.stringify([{ amount: "10.00", personName: "Sam" }]) })).toBe(false);
    expect(bad({ paybacks: JSON.stringify([{ amount: "120.00", personName: "Sam" }]) })).toBe(false);
    expect(bad({ splits: JSON.stringify([{ categoryId: groceries, amount: "60.00" }, { categoryId: household, amount: "40.00" }]) })).toBe(true);
  });
});

describe("paybacks", () => {
  it("creates people by name once, tracks expected vs received, and can be marked or removed", async () => {
    const { id } = await createTransaction(db, a, {
      ...base,
      date: "2026-12-02",
      title: "Dinner out",
      amount: 9000,
      categoryId: groceries,
      paybacks: [
        { amount: 3000, personName: "Alex", status: "expected" },
        { amount: 3000, personName: "alex", status: "received" },
        { amount: 3000, personName: "", status: "expected" },
      ],
    });
    expect((await listPeople(db, a)).map((p) => p.name)).toEqual(["Alex"]);

    let [row] = await listTransactions(db, a, { id });
    expect(row).toMatchObject({ expectedCents: 6000, reimbursedCents: 3000 });
    expect(row.paybacks).toHaveLength(3);
    expect(row.paybacks.filter((p) => p.personName === "Alex")).toHaveLength(2);

    const owedBefore = await owedToYou(db, a);
    const firstExpected = row.paybacks.find((p) => p.status === "expected")!;
    await setPaybackStatus(db, a, firstExpected.id, "received");
    await deletePayback(db, a, row.paybacks.find((p) => p.personName === null)!.id);
    [row] = await listTransactions(db, a, { id });
    expect(row).toMatchObject({ expectedCents: 0, reimbursedCents: 6000 });
    expect((await owedToYou(db, a)).totalCents).toBe(owedBefore.totalCents - 6000);
  });

  it("won't let another household change or remove a payback", async () => {
    const { id } = await createTransaction(db, a, {
      ...base,
      date: "2026-12-03",
      title: "Tickets",
      amount: 4000,
      categoryId: groceries,
      paybacks: [{ amount: 2000, personName: "Sam", status: "expected" }],
    });
    const [row] = await listTransactions(db, a, { id });
    await expect(setPaybackStatus(db, b, row.paybacks[0].id, "received")).rejects.toThrow();
    await expect(deletePayback(db, b, row.paybacks[0].id)).rejects.toThrow();
    expect((await listTransactions(db, a, { id }))[0].expectedCents).toBe(2000);
  });
});

describe("autofill", () => {
  it("suggests each title once with its latest values, most used first, skipping splits and archived categories", async () => {
    const coffee = { ...base, title: "Coffee", categoryId: groceries };
    await createTransaction(db, a, { ...coffee, date: "2026-11-01", amount: 450 });
    await createTransaction(db, a, { ...coffee, date: "2026-11-05", amount: 500, paymentMethodId: card });
    await createTransaction(db, a, { ...coffee, title: "coffee", date: "2026-10-01", amount: 300 });
    const old = (await createCategory(db, a, { name: "Old", icon: "x", parentId: null })).id;
    await createTransaction(db, a, { ...base, title: "Gym", categoryId: old, date: "2026-11-01", amount: 2000 });
    await archiveCategory(db, a, old);

    const list = await titleSuggestions(db, a);
    const coffeeRows = list.filter((s) => s.title.toLowerCase() === "coffee");
    expect(coffeeRows).toHaveLength(1);
    expect(coffeeRows[0]).toMatchObject({ title: "Coffee", amountCents: 500, paymentMethodId: card, uses: 3 });
    expect(list[0].title).toBe("Coffee");
    expect(list.some((s) => s.title === "Gym")).toBe(false);
    expect(list.some((s) => s.title === "Costco run")).toBe(false);
    expect(await titleSuggestions(db, b)).toEqual([]);
  });

  it("remembers the last card used", async () => {
    expect(await lastPaymentMethodId(db, b)).toBeNull();
    await createTransaction(db, a, { ...base, title: "Bus", categoryId: groceries, date: "2026-12-10", amount: 275, paymentMethodId: card });
    expect(await lastPaymentMethodId(db, a)).toBe(card);
  });

  it("finds tags case-insensitively instead of making duplicates", async () => {
    const one = await createTag(db, a, "Vacation");
    const two = await createTag(db, a, "vacation");
    expect(two.id).toBe(one.id);
  });
});
