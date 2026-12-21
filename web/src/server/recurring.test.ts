import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { recurringRule, tag, transaction, transactionTag } from "@/db/schema";
import type { Db } from "@/db/types";
import { createHousehold, createTestDb } from "@/test/db";
import { createCategory } from "./catalog";
import {
  confirmRecurring,
  createRecurringRule,
  deleteRecurringRule,
  listDueRules,
  listRecurringRules,
  setRecurringActive,
  skipRecurring,
  updateRecurringRule,
} from "./recurring";
import { NotFoundError, type HouseholdContext } from "./scope";
import { createTransaction, monthSummary } from "./transactions";

let db: Db;
let close: () => Promise<void>;
let h: HouseholdContext;
let other: HouseholdContext;
let cat: string;

beforeAll(async () => {
  ({ db, close } = await createTestDb());
  h = await createHousehold(db);
  other = await createHousehold(db);
  cat = (await createCategory(db, h, { name: "Rent", icon: "home", parentId: null })).id;
});

afterAll(async () => close());

const rule = (startDate: string, extra: object = {}) => ({
  title: "Rent",
  type: "expense" as const,
  amount: 150000,
  categoryId: cat,
  paymentMethodId: null,
  cadence: "monthly" as const,
  interval: 1,
  startDate,
  endDate: null,
  amountVaries: false,
  ...extra,
});

describe("recurring rules", () => {
  it("shows a rule as due once its date arrives", async () => {
    const { id } = await createRecurringRule(db, h, rule("2026-01-31"));
    expect((await listDueRules(db, h, "2026-01-30")).map((r) => r.id)).not.toContain(id);
    expect((await listDueRules(db, h, "2026-01-31")).map((r) => r.id)).toContain(id);
    expect(await listDueRules(db, other, "2026-12-31")).toEqual([]);
  });

  it("confirming logs the entry and moves the date forward, keeping the anchor day", async () => {
    const { id } = await createRecurringRule(db, h, rule("2026-01-31"));
    const first = await confirmRecurring(db, h, id);
    const [logged] = await db.select().from(transaction).where(eq(transaction.id, first.id));
    expect(logged).toMatchObject({ date: "2026-01-31", amountCents: 150000, recurringRuleId: id, createdBy: h.userId });

    let [r] = await db.select().from(recurringRule).where(eq(recurringRule.id, id));
    expect(r.nextDueDate).toBe("2026-02-28");
    await confirmRecurring(db, h, id, { amountCents: 155000 });
    [r] = await db.select().from(recurringRule).where(eq(recurringRule.id, id));
    expect(r.nextDueDate).toBe("2026-03-31");
  });

  it("skipping moves the date without logging", async () => {
    const { id } = await createRecurringRule(db, h, rule("2026-05-10", { cadence: "weekly", interval: 2 }));
    await skipRecurring(db, h, id);
    const [r] = await db.select().from(recurringRule).where(eq(recurringRule.id, id));
    expect(r.nextDueDate).toBe("2026-05-24");
    expect(await db.select().from(transaction).where(eq(transaction.recurringRuleId, id))).toEqual([]);
  });

  it("deactivates a rule after its end date", async () => {
    const { id } = await createRecurringRule(db, h, rule("2026-06-01", { endDate: "2026-06-15" }));
    await confirmRecurring(db, h, id);
    const [r] = await db.select().from(recurringRule).where(eq(recurringRule.id, id));
    expect(r.active).toBe(false);
    await expect(confirmRecurring(db, h, id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("another household can't confirm or skip it", async () => {
    const { id } = await createRecurringRule(db, h, rule("2026-07-01"));
    await expect(confirmRecurring(db, other, id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(skipRecurring(db, other, id)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("managing recurring items", () => {
  it("won't log or skip an occurrence the screen no longer shows", async () => {
    const { id } = await createRecurringRule(db, h, rule("2026-09-01"));
    await confirmRecurring(db, h, id, { dueDate: "2026-09-01" });
    // A second tap (or a partner on another phone) still showing Sep 1 doesn't log Oct 1.
    await expect(confirmRecurring(db, h, id, { dueDate: "2026-09-01" })).rejects.toBeInstanceOf(NotFoundError);
    await expect(skipRecurring(db, h, id, "2026-09-01")).rejects.toBeInstanceOf(NotFoundError);
    expect(await db.select().from(transaction).where(eq(transaction.recurringRuleId, id))).toHaveLength(1);
  });

  it("edits a rule, re-anchoring on the new date, and lists it with names", async () => {
    const { id } = await createRecurringRule(db, h, rule("2026-10-31"));
    await updateRecurringRule(db, h, { ...rule("2026-11-15", { title: "Rent (new lease)", amount: 160000, amountVaries: true }), id });
    const [row] = (await listRecurringRules(db, h)).filter((r) => r.id === id);
    expect(row).toMatchObject({ title: "Rent (new lease)", amountCents: 160000, nextDueDate: "2026-11-15", categoryName: "Rent", amountVaries: true });
    await confirmRecurring(db, h, id);
    const [r] = await db.select().from(recurringRule).where(eq(recurringRule.id, id));
    expect(r.nextDueDate).toBe("2026-12-15");
    await expect(updateRecurringRule(db, other, { ...rule("2026-11-15"), id })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("a paused rule never comes due until resumed", async () => {
    const { id } = await createRecurringRule(db, h, rule("2026-11-01"));
    await setRecurringActive(db, h, id, false);
    expect((await listDueRules(db, h, "2026-12-31")).map((r) => r.id)).not.toContain(id);
    await setRecurringActive(db, h, id, true);
    expect((await listDueRules(db, h, "2026-12-31")).map((r) => r.id)).toContain(id);
    await expect(setRecurringActive(db, other, id, false)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("deleting a rule keeps the entries it logged", async () => {
    const { id } = await createRecurringRule(db, h, rule("2026-04-01"));
    const logged = await confirmRecurring(db, h, id);
    await expect(deleteRecurringRule(db, other, id)).rejects.toBeInstanceOf(NotFoundError);
    await deleteRecurringRule(db, h, id);
    expect(await db.select().from(recurringRule).where(eq(recurringRule.id, id))).toEqual([]);
    const [row] = await db.select().from(transaction).where(eq(transaction.id, logged.id));
    expect(row.recurringRuleId).toBeNull();
  });

  it("'Repeats' on a new entry logs it now and sets up the next one", async () => {
    const entry = await createTransaction(db, h, {
      type: "expense",
      date: "2026-01-31",
      title: "Gym",
      notes: "",
      amount: 4500,
      categoryId: cat,
      paymentMethodId: null,
      tagIds: [],
      repeat: "monthly",
    });
    const [row] = await db.select().from(transaction).where(eq(transaction.id, entry.id));
    const [r] = await db.select().from(recurringRule).where(eq(recurringRule.id, row.recurringRuleId!));
    expect(r).toMatchObject({ title: "Gym", amountCents: 4500, cadence: "monthly", nextDueDate: "2026-02-28", anchorDay: 31 });
  });
});

describe("spending exclusions", () => {
  it("leaves out entries tagged 'leave out of monthly spending' unless asked", async () => {
    const x = await createHousehold(db);
    const c = (await createCategory(db, x, { name: "Home", icon: "home", parentId: null })).id;
    const [big] = await db.insert(tag).values({ householdId: x.householdId, name: "big purchase", excludeFromSpending: true }).returning();
    await createTransaction(db, x, { type: "expense", date: "2026-08-03", title: "Couch", notes: "", amount: 200000, categoryId: c, paymentMethodId: null, tagIds: [big.id] });
    await createTransaction(db, x, { type: "expense", date: "2026-08-04", title: "Lunch", notes: "", amount: 1500, categoryId: c, paymentMethodId: null, tagIds: [] });
    expect((await monthSummary(db, x, "2026-08-01")).expenseCents).toBe(1500);
    expect((await monthSummary(db, x, "2026-08-01", { includeExcluded: true })).expenseCents).toBe(201500);
  });

  it("won't attach another household's tag", async () => {
    const [foreign] = await db.insert(tag).values({ householdId: other.householdId, name: "theirs" }).returning();
    await expect(
      createTransaction(db, h, { type: "expense", date: "2026-08-03", title: "x", notes: "", amount: 1, categoryId: cat, paymentMethodId: null, tagIds: [foreign.id] }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(await db.select().from(transactionTag).where(eq(transactionTag.tagId, foreign.id))).toEqual([]);
  });
});
