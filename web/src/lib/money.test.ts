import { describe, expect, it } from "vitest";
import { centsToInput, dollarsToCents, formatCents, parseAmountToCents, sumCents } from "./money";

describe("parseAmountToCents", () => {
  it.each([
    ["12", 1200],
    ["12.5", 1250],
    ["12.34", 1234],
    ["0.01", 1],
    ["$1,234.56", 123456],
    ["  7.10 ", 710],
  ])("parses %s", (input, cents) => {
    expect(parseAmountToCents(input)).toBe(cents);
  });

  it.each(["", "0", "0.00", "-5", "12.345", "abc", "1.2.3", "1e3", "$", "Infinity", "99999999999"])(
    "rejects %s",
    (input) => {
      expect(parseAmountToCents(input)).toBeNull();
    },
  );

  it("never goes through floating point", () => {
    // 0.1 + 0.2 style errors would show up here.
    expect(parseAmountToCents("0.29")).toBe(29);
    expect(parseAmountToCents("1.15")).toBe(115);
  });
});

describe("dollarsToCents", () => {
  it("rounds legacy floats once", () => {
    expect(dollarsToCents(0.29)).toBe(29);
    expect(dollarsToCents(19.99)).toBe(1999);
    expect(dollarsToCents(447586.5)).toBe(44758650);
    expect(dollarsToCents(0.1 + 0.2)).toBe(30);
  });

  it("rejects non-finite values", () => {
    expect(() => dollarsToCents(Number.NaN)).toThrow();
  });
});

describe("formatting", () => {
  it("formats cents as dollars", () => {
    expect(formatCents(123456)).toBe("$1,234.56");
    expect(formatCents(-5)).toBe("-$0.05");
  });

  it("round-trips through form input", () => {
    for (const cents of [1, 10, 99, 100, 123456]) {
      expect(parseAmountToCents(centsToInput(cents))).toBe(cents);
    }
  });

  it("sums exactly", () => {
    expect(sumCents([10, 20, 30])).toBe(60);
  });
});
