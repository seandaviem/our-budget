import { relations, sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { organization, user } from "./auth";

/**
 * App tables. Every row belongs to one household (a Better Auth organization).
 *
 * Integrity rules enforced by Postgres itself, not just by app code:
 * - money is integer cents and always positive (the type says which way it flows);
 * - every reference to another household-owned row is a composite foreign key on
 *   (household_id, id), so an entry can never point at another household's
 *   category, payment method, tag, person or recurring rule;
 * - categories and payment methods are archived, never deleted, so deletes are
 *   restricted while entries still use them.
 */

export const transactionType = pgEnum("transaction_type", ["income", "expense"]);
export const cadence = pgEnum("cadence", ["weekly", "monthly", "yearly"]);
export const reimbursementStatus = pgEnum("reimbursement_status", ["expected", "received"]);

const id = () => uuid("id").primaryKey().defaultRandom();
const householdId = () =>
  text("household_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" });
const timestamps = () => ({
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const category = pgTable(
  "category",
  {
    id: id(),
    householdId: householdId(),
    name: text("name").notNull(),
    icon: text("icon").notNull().default("receipt"),
    parentId: uuid("parent_id"),
    sortOrder: integer("sort_order").notNull().default(0),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    legacyId: integer("legacy_id"),
    ...timestamps(),
  },
  (t) => [
    unique("category_household_id_uq").on(t.householdId, t.id),
    foreignKey({
      name: "category_parent_fk",
      columns: [t.householdId, t.parentId],
      foreignColumns: [t.householdId, t.id],
    }).onDelete("restrict"),
    check("category_not_own_parent", sql`${t.parentId} is null or ${t.parentId} <> ${t.id}`),
    index("category_household_idx").on(t.householdId, t.sortOrder),
  ],
);

export const paymentMethod = pgTable(
  "payment_method",
  {
    id: id(),
    householdId: householdId(),
    name: text("name").notNull(),
    icon: text("icon").notNull().default("credit-card"),
    sortOrder: integer("sort_order").notNull().default(0),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    legacyId: integer("legacy_id"),
    ...timestamps(),
  },
  (t) => [unique("payment_method_household_id_uq").on(t.householdId, t.id)],
);

export const person = pgTable(
  "person",
  {
    id: id(),
    householdId: householdId(),
    name: text("name").notNull(),
    ...timestamps(),
  },
  (t) => [unique("person_household_id_uq").on(t.householdId, t.id)],
);

export const tag = pgTable(
  "tag",
  {
    id: id(),
    householdId: householdId(),
    name: text("name").notNull(),
    /** Tagged entries are left out of monthly spending by default (e.g. "big purchase"). */
    excludeFromSpending: boolean("exclude_from_spending").notNull().default(false),
    ...timestamps(),
  },
  (t) => [
    unique("tag_household_id_uq").on(t.householdId, t.id),
    uniqueIndex("tag_household_name_uq").on(t.householdId, sql`lower(${t.name})`),
  ],
);

export const recurringRule = pgTable(
  "recurring_rule",
  {
    id: id(),
    householdId: householdId(),
    title: text("title").notNull(),
    type: transactionType("type").notNull(),
    amountCents: integer("amount_cents").notNull(),
    categoryId: uuid("category_id").notNull(),
    paymentMethodId: uuid("payment_method_id"),
    cadence: cadence("cadence").notNull(),
    interval: integer("interval").notNull().default(1),
    /** Day of month the rule was anchored to, so Jan 31 → Feb 28 → Mar 31 doesn't drift. */
    anchorDay: integer("anchor_day").notNull(),
    nextDueDate: date("next_due_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }),
    /** The bill changes each time (utilities, insurance), so the review asks you to check it. */
    amountVaries: boolean("amount_varies").notNull().default(false),
    active: boolean("active").notNull().default(true),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    ...timestamps(),
  },
  (t) => [
    unique("recurring_rule_household_id_uq").on(t.householdId, t.id),
    foreignKey({
      name: "recurring_rule_category_fk",
      columns: [t.householdId, t.categoryId],
      foreignColumns: [category.householdId, category.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "recurring_rule_payment_method_fk",
      columns: [t.householdId, t.paymentMethodId],
      foreignColumns: [paymentMethod.householdId, paymentMethod.id],
    }).onDelete("restrict"),
    check("recurring_rule_amount_positive", sql`${t.amountCents} > 0`),
    check("recurring_rule_interval_positive", sql`${t.interval} between 1 and 99`),
    check("recurring_rule_anchor_day", sql`${t.anchorDay} between 1 and 31`),
    index("recurring_rule_due_idx").on(t.householdId, t.active, t.nextDueDate),
  ],
);

export const transaction = pgTable(
  "transaction",
  {
    id: id(),
    householdId: householdId(),
    type: transactionType("type").notNull(),
    /** A calendar date with no time zone, so an entry never shifts a day. */
    date: date("date", { mode: "string" }).notNull(),
    title: text("title").notNull(),
    notes: text("notes").notNull().default(""),
    amountCents: integer("amount_cents").notNull(),
    categoryId: uuid("category_id").notNull(),
    paymentMethodId: uuid("payment_method_id"),
    /** Who logged it. Empty for rows migrated from the old app. */
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    recurringRuleId: uuid("recurring_rule_id"),
    /**
     * Entries split from one receipt share this id: each part has its own category and
     * amount, so every total and category report works on parts without special cases.
     */
    splitGroupId: uuid("split_group_id"),
    legacyId: integer("legacy_id"),
    ...timestamps(),
  },
  (t) => [
    unique("transaction_household_id_uq").on(t.householdId, t.id),
    index("transaction_split_group_idx").on(t.householdId, t.splitGroupId),
    foreignKey({
      name: "transaction_category_fk",
      columns: [t.householdId, t.categoryId],
      foreignColumns: [category.householdId, category.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "transaction_payment_method_fk",
      columns: [t.householdId, t.paymentMethodId],
      foreignColumns: [paymentMethod.householdId, paymentMethod.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "transaction_recurring_rule_fk",
      columns: [t.householdId, t.recurringRuleId],
      foreignColumns: [recurringRule.householdId, recurringRule.id],
    }).onDelete("restrict"),
    check("transaction_amount_positive", sql`${t.amountCents} > 0`),
    index("transaction_household_date_idx").on(t.householdId, t.date),
    index("transaction_household_category_idx").on(t.householdId, t.categoryId),
  ],
);

export const transactionTag = pgTable(
  "transaction_tag",
  {
    householdId: householdId(),
    transactionId: uuid("transaction_id").notNull(),
    tagId: uuid("tag_id").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.transactionId, t.tagId] }),
    foreignKey({
      name: "transaction_tag_transaction_fk",
      columns: [t.householdId, t.transactionId],
      foreignColumns: [transaction.householdId, transaction.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "transaction_tag_tag_fk",
      columns: [t.householdId, t.tagId],
      foreignColumns: [tag.householdId, tag.id],
    }).onDelete("cascade"),
    index("transaction_tag_tag_idx").on(t.tagId),
  ],
);

export const reimbursement = pgTable(
  "reimbursement",
  {
    id: id(),
    householdId: householdId(),
    transactionId: uuid("transaction_id").notNull(),
    amountCents: integer("amount_cents").notNull(),
    date: date("date", { mode: "string" }).notNull(),
    paymentMethodId: uuid("payment_method_id"),
    personId: uuid("person_id"),
    status: reimbursementStatus("status").notNull().default("received"),
    notes: text("notes").notNull().default(""),
    legacyId: integer("legacy_id"),
    ...timestamps(),
  },
  (t) => [
    foreignKey({
      name: "reimbursement_transaction_fk",
      columns: [t.householdId, t.transactionId],
      foreignColumns: [transaction.householdId, transaction.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "reimbursement_payment_method_fk",
      columns: [t.householdId, t.paymentMethodId],
      foreignColumns: [paymentMethod.householdId, paymentMethod.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "reimbursement_person_fk",
      columns: [t.householdId, t.personId],
      foreignColumns: [person.householdId, person.id],
    }).onDelete("restrict"),
    check("reimbursement_amount_positive", sql`${t.amountCents} > 0`),
    index("reimbursement_transaction_idx").on(t.transactionId),
    index("reimbursement_household_status_idx").on(t.householdId, t.status),
  ],
);

export const budgetTarget = pgTable(
  "budget_target",
  {
    id: id(),
    householdId: householdId(),
    categoryId: uuid("category_id").notNull(),
    amountCents: integer("amount_cents").notNull(),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex("budget_target_household_category_uq").on(t.householdId, t.categoryId),
    foreignKey({
      name: "budget_target_category_fk",
      columns: [t.householdId, t.categoryId],
      foreignColumns: [category.householdId, category.id],
    }).onDelete("cascade"),
    check("budget_target_amount_positive", sql`${t.amountCents} > 0`),
  ],
);

export const categoryRelations = relations(category, ({ one, many }) => ({
  parent: one(category, { fields: [category.parentId], references: [category.id], relationName: "parent" }),
  children: many(category, { relationName: "parent" }),
  transactions: many(transaction),
}));

export const transactionRelations = relations(transaction, ({ one, many }) => ({
  category: one(category, { fields: [transaction.categoryId], references: [category.id] }),
  paymentMethod: one(paymentMethod, { fields: [transaction.paymentMethodId], references: [paymentMethod.id] }),
  recurringRule: one(recurringRule, { fields: [transaction.recurringRuleId], references: [recurringRule.id] }),
  createdByUser: one(user, { fields: [transaction.createdBy], references: [user.id] }),
  reimbursements: many(reimbursement),
  tags: many(transactionTag),
}));

export const paymentMethodRelations = relations(paymentMethod, ({ many }) => ({
  transactions: many(transaction),
}));

export const transactionTagRelations = relations(transactionTag, ({ one }) => ({
  transaction: one(transaction, { fields: [transactionTag.transactionId], references: [transaction.id] }),
  tag: one(tag, { fields: [transactionTag.tagId], references: [tag.id] }),
}));

export const reimbursementRelations = relations(reimbursement, ({ one }) => ({
  transaction: one(transaction, { fields: [reimbursement.transactionId], references: [transaction.id] }),
  person: one(person, { fields: [reimbursement.personId], references: [person.id] }),
  paymentMethod: one(paymentMethod, { fields: [reimbursement.paymentMethodId], references: [paymentMethod.id] }),
}));
