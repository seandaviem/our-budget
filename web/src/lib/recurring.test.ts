import { describe, expect, it } from "vitest";
import { describeCadence, isComingUp } from "./recurring";

describe("recurring labels", () => {
  it("describes the cadence in plain words", () => {
    expect(describeCadence("monthly", 1)).toBe("Every month");
    expect(describeCadence("weekly", 2)).toBe("Every 2 weeks");
    expect(describeCadence("yearly", 1)).toBe("Every year");
  });

  it("counts only the next month as coming up", () => {
    expect(isComingUp("2026-12-21", "2026-12-20")).toBe(true);
    expect(isComingUp("2026-12-20", "2026-12-20")).toBe(false);
    expect(isComingUp("2027-01-20", "2026-12-20")).toBe(true);
    expect(isComingUp("2027-01-21", "2026-12-20")).toBe(false);
  });
});
