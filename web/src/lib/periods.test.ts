import { describe, expect, it } from "vitest";
import { averageWindow, monthPace, monthsIn, periodTitle, resolvePeriod } from "./periods";

const today = "2026-12-20";

describe("resolvePeriod", () => {
  it("defaults to this month and clamps future months", () => {
    const p = resolvePeriod({}, today, null);
    expect(p).toMatchObject({ kind: "month", from: "2026-12-01", to: "2026-12-31", current: true, nextParam: null, prevParam: "month=2026-11" });
    expect(resolvePeriod({ month: "2027-03" }, today, null).from).toBe("2026-12-01");
    expect(resolvePeriod({ month: "nonsense" }, today, null).from).toBe("2026-12-01");
    expect(periodTitle(p)).toBe("December 2026");
  });

  it("compares a past month with the one before and the same month last year", () => {
    const p = resolvePeriod({ month: "2026-03" }, today, null);
    expect(p.previous).toMatchObject({ from: "2026-02-01", to: "2026-02-28", label: "Feb" });
    expect(p.yearAgo).toMatchObject({ from: "2025-03-01", to: "2025-03-31", label: "Mar 2025" });
    expect(p.nextParam).toBe("month=2026-04");
  });

  it("runs the current year to today and compares with last year to the same day", () => {
    const p = resolvePeriod({ period: "year" }, today, null);
    expect(p).toMatchObject({ from: "2026-01-01", to: "2026-12-20", months: 12, nextParam: null, anchorMonth: "2026-12-01" });
    expect(p.previous).toMatchObject({ from: "2025-01-01", to: "2025-12-20", label: "2025 to date" });
    const past = resolvePeriod({ period: "year", year: "2024" }, today, null);
    expect(past).toMatchObject({ to: "2024-12-31", anchorMonth: "2024-12-01", nextParam: "period=year&year=2025" });
    expect(periodTitle(past)).toBe("2024");
  });

  it("starts all time at the first entry", () => {
    const p = resolvePeriod({ period: "all" }, today, "2019-06-14");
    expect(p).toMatchObject({ from: "2019-06-14", to: today, months: 91 });
    expect(resolvePeriod({ period: "all" }, today, null).from).toBe("2026-12-01");
  });
});

describe("windows", () => {
  it("averages over the 12 months before the anchor", () => {
    expect(averageWindow("2026-12-01")).toEqual({ from: "2025-12-01", to: "2026-11-30" });
  });
  it("lists months in a range", () => {
    expect(monthsIn("2026-10-15", "2027-01-02")).toEqual(["2026-10-01", "2026-11-01", "2026-12-01", "2027-01-01"]);
  });
});

describe("monthPace", () => {
  it("projects the month from the daily rate so far", () => {
    expect(monthPace(100000, "2026-12-10", "2026-12-01")).toBe(310000);
    expect(monthPace(100000, "2026-12-31", "2026-12-01")).toBe(100000);
  });
  it("says nothing early in the month or for another month", () => {
    expect(monthPace(100000, "2026-12-04", "2026-12-01")).toBeNull();
    expect(monthPace(100000, "2026-12-10", "2026-11-01")).toBeNull();
  });
});
