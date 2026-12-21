import { describe, expect, it } from "vitest";
import { datePresets, filtersToQuery, hasFilters, parseFilters } from "./filters";

const ID = "3f2b8c1e-9d4a-4b7e-8c2f-1a2b3c4d5e6f";

describe("filters", () => {
  it("reads valid filters and drops the rest", () => {
    expect(parseFilters({ q: "  sushi ", type: "expense", category: ID, card: "nope", tag: ID, from: "2026-01-01", to: "2026-13-01", owed: "1" })).toEqual({
      q: "sushi",
      type: "expense",
      categoryId: ID,
      tagId: ID,
      from: "2026-01-01",
      owed: true,
    });
    expect(parseFilters({ type: "other", q: "" })).toEqual({});
  });

  it("swaps a backwards date range", () => {
    expect(parseFilters(new URLSearchParams("from=2026-05-01&to=2026-02-01"))).toEqual({ from: "2026-02-01", to: "2026-05-01" });
  });

  it("round-trips through the query string", () => {
    const f = { q: "a&b", type: "income" as const, paymentMethodId: ID, from: "2026-01-01", to: "2026-01-31", owed: true };
    const query = filtersToQuery(f);
    expect(query.startsWith("?")).toBe(true);
    expect(parseFilters(new URLSearchParams(query.slice(1)))).toEqual(f);
    expect(filtersToQuery({})).toBe("");
    expect(hasFilters({})).toBe(false);
    expect(hasFilters({ owed: true })).toBe(true);
  });

  it("offers month and year presets", () => {
    const presets = datePresets("2026-03-15");
    expect(presets.find((p) => p.key === "this-month")).toMatchObject({ from: "2026-03-01", to: "2026-03-31" });
    expect(presets.find((p) => p.key === "last-month")).toMatchObject({ from: "2026-02-01", to: "2026-02-28" });
    expect(presets.find((p) => p.key === "last-90")).toMatchObject({ from: "2026-01-01", to: "2026-03-31" });
    expect(presets.find((p) => p.key === "last-year")).toMatchObject({ from: "2025-01-01", to: "2025-12-31" });
  });
});
