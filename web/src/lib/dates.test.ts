import { describe, expect, it } from "vitest";
import { addDays, addMonths, isDue, isIsoDate, monthBounds, nextOccurrence, todayIn } from "./dates";

describe("isIsoDate", () => {
  it("accepts real dates only", () => {
    expect(isIsoDate("2024-02-29")).toBe(true);
    expect(isIsoDate("2023-02-29")).toBe(false);
    expect(isIsoDate("2024-13-01")).toBe(false);
    expect(isIsoDate("2024-1-01")).toBe(false);
    expect(isIsoDate("not a date")).toBe(false);
  });
});

describe("addMonths", () => {
  it("clamps to the end of shorter months and recovers the anchor day", () => {
    const feb = addMonths("2025-01-31", 1, 31);
    expect(feb).toBe("2025-02-28");
    expect(addMonths(feb, 1, 31)).toBe("2025-03-31");
    expect(addMonths("2024-01-31", 1, 31)).toBe("2024-02-29");
  });

  it("crosses year boundaries", () => {
    expect(addMonths("2025-11-15", 3)).toBe("2026-02-15");
    expect(addMonths("2025-01-15", -1)).toBe("2024-12-15");
  });
});

describe("nextOccurrence", () => {
  it("handles each cadence", () => {
    expect(nextOccurrence("2025-12-29", "weekly", 1)).toBe("2026-01-05");
    expect(nextOccurrence("2025-01-10", "weekly", 2)).toBe("2025-01-24");
    expect(nextOccurrence("2025-01-31", "monthly", 1, 31)).toBe("2025-02-28");
    expect(nextOccurrence("2024-02-29", "yearly", 1, 29)).toBe("2025-02-28");
    expect(nextOccurrence("2025-02-28", "yearly", 1, 29)).toBe("2026-02-28");
  });

  it("rejects a bad interval", () => {
    expect(() => nextOccurrence("2025-01-01", "monthly", 0)).toThrow();
  });
});

describe("isDue", () => {
  it("is due on or after the date, until the end date", () => {
    expect(isDue("2025-03-01", "2025-02-28")).toBe(false);
    expect(isDue("2025-03-01", "2025-03-01")).toBe(true);
    expect(isDue("2025-03-01", "2025-04-01")).toBe(true);
    expect(isDue("2025-03-01", "2025-04-01", "2025-02-01")).toBe(false);
  });
});

describe("calendar helpers", () => {
  it("adds days across months", () => {
    expect(addDays("2024-02-28", 2)).toBe("2024-03-01");
  });

  it("gives month bounds", () => {
    expect(monthBounds("2024-02-10")).toEqual({ start: "2024-02-01", end: "2024-02-29" });
  });

  it("uses the household time zone for today", () => {
    // 03:30 UTC on Jan 1 is still Dec 31 in New York.
    expect(todayIn("America/New_York", new Date("2026-01-01T03:30:00Z"))).toBe("2025-12-31");
    expect(todayIn("UTC", new Date("2026-01-01T03:30:00Z"))).toBe("2026-01-01");
  });
});
