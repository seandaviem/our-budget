import { describe, expect, it } from "vitest";
import { parseAmountToCents } from "./money";
import { centsToField, finishAmount, formatAmountTyping } from "./amount-input";

describe("formatAmountTyping", () => {
  it.each([
    ["", ""],
    ["1", "1"],
    ["1234", "1,234"],
    ["1234567.8", "1,234,567.8"],
    ["$1,2a34.567", "1,234.56"],
    [".5", "0.5"],
    ["007", "7"],
    ["1.2.3", "1.23"],
    ["12.", "12."],
  ])("%j → %j", (input, expected) => {
    expect(formatAmountTyping(input)).toBe(expected);
  });

  it("produces text the server parses to the same cents", () => {
    expect(parseAmountToCents(formatAmountTyping("1234.5"))).toBe(123450);
  });
});

describe("finishAmount", () => {
  it.each([
    ["", ""],
    ["12", "12.00"],
    ["1,200.5", "1,200.50"],
    ["12.", "12.00"],
  ])("%j → %j", (input, expected) => {
    expect(finishAmount(input)).toBe(expected);
  });
});

describe("centsToField", () => {
  it("formats cents with grouping and two decimals", () => {
    expect(centsToField(123456)).toBe("1,234.56");
    expect(centsToField(5)).toBe("0.05");
  });
});
