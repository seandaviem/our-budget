import { describe, expect, it } from "vitest";
import { evenShares, remainingCents } from "./split";

describe("evenShares", () => {
  it("splits evenly when it divides", () => {
    expect(evenShares(9000, 3)).toEqual([3000, 3000, 3000]);
  });

  it("gives the payer the leftover cents so everyone else owes the same", () => {
    expect(evenShares(10000, 3)).toEqual([3334, 3333, 3333]);
    expect(evenShares(1, 2)).toEqual([1, 0]);
  });

  it("always adds back up to the total", () => {
    for (const [total, ways] of [[8642, 2], [12345, 7], [99, 4]]) {
      expect(evenShares(total, ways).reduce((a, b) => a + b, 0)).toBe(total);
    }
  });

  it("rejects nonsense", () => {
    expect(() => evenShares(0, 2)).toThrow();
    expect(() => evenShares(100, 0)).toThrow();
  });
});

describe("remainingCents", () => {
  it("counts blanks as nothing and goes negative when over", () => {
    expect(remainingCents(1000, [400, null])).toBe(600);
    expect(remainingCents(1000, [600, 600])).toBe(-200);
  });
});
