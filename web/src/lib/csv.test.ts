import { describe, expect, it } from "vitest";
import { centsToDecimal, csvCell, csvRow } from "./csv";

describe("csv", () => {
  it("quotes commas, quotes and line breaks", () => {
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell("a, b")).toBe('"a, b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("two\nlines")).toBe('"two\nlines"');
  });

  it("defuses formulas in text but leaves numbers alone", () => {
    expect(csvCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(csvCell("-5 refund")).toBe("'-5 refund");
    expect(csvCell("@me")).toBe("'@me");
    expect(csvCell(-5)).toBe("-5");
  });

  it("writes rows and cents", () => {
    expect(csvRow(["2026-01-02", null, 3])).toBe("2026-01-02,,3");
    expect(centsToDecimal(123450)).toBe("1234.50");
    expect(centsToDecimal(5)).toBe("0.05");
    expect(centsToDecimal(-199)).toBe("-1.99");
  });
});
