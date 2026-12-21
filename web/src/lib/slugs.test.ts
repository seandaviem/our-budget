import { describe, expect, it } from "vitest";
import { categorySlugs, slugify } from "./slugs";

describe("slugify", () => {
  it("makes readable URL pieces", () => {
    expect(slugify("Dining")).toBe("dining");
    expect(slugify("  Kids' Activities ")).toBe("kids-activities");
    expect(slugify("Food & Drink")).toBe("food-and-drink");
    expect(slugify("Café")).toBe("cafe");
    expect(slugify("🎉")).toBe("category");
  });
});

describe("categorySlugs", () => {
  it("keeps slugs unique, active categories first", () => {
    const slugs = categorySlugs([
      { id: "a", name: "Dining", archivedAt: new Date() },
      { id: "b", name: "Dining" },
      { id: "c", name: "dining!" },
      { id: "d", name: "Groceries" },
    ]);
    expect(slugs.get("b")).toBe("dining");
    expect(slugs.get("c")).toBe("dining-2");
    expect(slugs.get("a")).toBe("dining-3");
    expect(slugs.get("d")).toBe("groceries");
  });
});
