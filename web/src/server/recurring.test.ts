import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { recurringRule, tag, transaction, transactionTag } from "@/db/schema";
import type { Db } from "@/db/types";
import { createHousehold, createTestDb } from "@/test/db";
import { createCategory } from "./catalog";
import { confirmRecurring, createRecurringRule, listDueRules, skipRecurring } from "./recurring";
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
