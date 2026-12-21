import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { reimbursement, tag } from "@/db/schema";
import type { Db } from "@/db/types";
import { createHousehold, createTestDb } from "@/test/db";
import { createCategory } from "./catalog";
import type { HouseholdContext } from "./scope";
import { NotFoundError } from "./scope";
import { createTransaction, deleteTransaction, getTransaction, listTransactions, restoreTransaction } from "./transactions";

let db: Db;
let close: () => Promise<void>;
let a: HouseholdContext;
let b: HouseholdContext;
let aCategory: string;

beforeAll(async () => {
  ({ db, close } = await createTestDb());
  a = await createHousehold(db, "A");
  b = await createHousehold(db, "B");
  aCategory = (await createCategory(db, a, { name: "Gifts", icon: "receipt", parentId: null })).id;
});

afterAll(async () => close());

describe("delete and undo", () => {
  it("restores the entry with its tags, notes and reimbursements after a round trip through JSON", async () => {
    const [t] = await db.insert(tag).values({ householdId: a.householdId, name: "Birthday" }).returning();
    const { id } = await createTransaction(db, a, {
      type: "expense",
      date: "2026-12-05",
      title: "Gift for Sam",
      notes: "Split with Alex",
      amount: 9000,
      categoryId: aCategory,
      paymentMethodId: null,
      tagIds: [t.id],
    });
    await db.insert(reimbursement).values({ householdId: a.householdId, transactionId: id, amountCents: 4500, date: "2026-12-06" });

    const deleted = await deleteTransaction(db, a, id);
    expect(await getTransaction(db, a, id)).toBeNull();

    // The undo token carries the snapshot as JSON, so Dates come back as strings.
    await restoreTransaction(db, a, JSON.parse(JSON.stringify(deleted)));
    const [row] = (await listTransactions(db, a)).filter((r) => r.id === id);
    expect(row).toMatchObject({ title: "Gift for Sam", notes: "Split with Alex", tagIds: [t.id], reimbursedCents: 4500 });
  });

  it("always restores into the caller's household, so another household can't receive it", async () => {
    const { id } = await createTransaction(db, a, {
      type: "expense",
      date: "2026-12-07",
      title: "Lunch",
      notes: "",
      amount: 1200,
      categoryId: aCategory,
      paymentMethodId: null,
      tagIds: [],
    });
    const deleted = await deleteTransaction(db, a, id);
    // Household B doesn't own the category, so the composite foreign key refuses it.
    await expect(restoreTransaction(db, b, deleted)).rejects.toBeInstanceOf(NotFoundError);
    expect(await getTransaction(db, b, id)).toBeNull();
  });
});
