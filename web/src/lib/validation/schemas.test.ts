import { describe, expect, it } from "vitest";
import { formDataToObject, recurringRuleInput, transactionInput } from "./schemas";

const valid = {
  type: "expense",
  date: "2026-12-20",
  title: "  Groceries ",
  amount: "$54.20",
  categoryId: "5f1f7c7e-1b2a-4c3d-9e8f-0a1b2c3d4e5f",
  paymentMethodId: "",
};

describe("transactionInput", () => {
  it("normalises a valid entry", () => {
    const parsed = transactionInput.parse(valid);
    expect(parsed).toMatchObject({ title: "Groceries", amount: 5420, paymentMethodId: null, notes: "", tagIds: [] });
  });

  it.each([
    ["type", "transfer"],
    ["date", "2026-02-30"],
    ["title", "   "],
    ["amount", "0"],
    ["amount", "12.345"],
    ["categoryId", "1"],
    ["paymentMethodId", "not-a-uuid"],
  ])("rejects a bad %s", (field, value) => {
    const result = transactionInput.safeParse({ ...valid, [field]: value });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].path[0]).toBe(field);
  });

  it("ignores unknown fields such as a household id", () => {
    const parsed = transactionInput.parse({ ...valid, householdId: "someone-else" });
    expect(parsed).not.toHaveProperty("householdId");
  });
});

describe("recurringRuleInput", () => {
  it("requires the end date to follow the start date", () => {
    const result = recurringRuleInput.safeParse({
      title: "Rent",
      type: "expense",
      amount: "1500",
      categoryId: valid.categoryId,
      cadence: "monthly",
      interval: "1",
      startDate: "2026-01-01",
      endDate: "2025-12-01",
    });
    expect(result.success).toBe(false);
  });
});

describe("formDataToObject", () => {
  it("collects repeated keys into arrays and skips action ids", () => {
    const fd = new FormData();
    fd.append("title", "Coffee");
    fd.append("tagIds", "a");
    fd.append("tagIds", "b");
    fd.append("$ACTION_ID_123", "");
    expect(formDataToObject(fd, ["tagIds", "other"])).toEqual({ title: "Coffee", tagIds: ["a", "b"], other: [] });
  });
});
