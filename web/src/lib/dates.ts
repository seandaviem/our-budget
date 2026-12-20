/**
 * Calendar dates are plain "YYYY-MM-DD" strings with no time zone, matching the
 * Postgres `date` columns. All arithmetic here is done in UTC on whole days so
 * it never depends on the server's clock zone.
 */

export type Cadence = "weekly" | "monthly" | "yearly";

export const HOUSEHOLD_TIME_ZONE = "America/New_York";

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isIsoDate(value: string): boolean {
  const m = ISO_DATE.exec(value);
  if (!m) return false;
  const [, y, mo, d] = m.map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

function parse(value: string): { y: number; m: number; d: number } {
  if (!isIsoDate(value)) throw new Error(`Not a calendar date: ${value}`);
  const [y, m, d] = value.split("-").map(Number);
  return { y, m, d };
}

function format(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function addDays(value: string, days: number): string {
  const { y, m, d } = parse(value);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return format(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

/**
 * Adds whole months, keeping the anchor day where the month allows it and
 * clamping to the month's last day otherwise (Jan 31 → Feb 28 → Mar 31).
 */
export function addMonths(value: string, months: number, anchorDay?: number): string {
  const { y, m, d } = parse(value);
  const index = y * 12 + (m - 1) + months;
  const ny = Math.floor(index / 12);
  const nm = (index % 12) + 1;
  const day = Math.min(anchorDay ?? d, daysInMonth(ny, nm));
  return format(ny, nm, day);
}

/** The next occurrence of a recurring rule after `from`. */
export function nextOccurrence(from: string, cadence: Cadence, interval: number, anchorDay?: number): string {
  if (!Number.isInteger(interval) || interval < 1) throw new Error(`Invalid interval: ${interval}`);
  switch (cadence) {
    case "weekly":
      return addDays(from, 7 * interval);
    case "monthly":
      return addMonths(from, interval, anchorDay);
    case "yearly":
      return addMonths(from, 12 * interval, anchorDay);
  }
}

/** A rule is due for review once its next date is today or earlier, and it hasn't ended. */
export function isDue(nextDueDate: string, today: string, endDate?: string | null): boolean {
  if (endDate && nextDueDate > endDate) return false;
  return nextDueDate <= today;
}

/** Today's calendar date in the household's time zone. */
export function todayIn(timeZone: string = HOUSEHOLD_TIME_ZONE, now: Date = new Date()): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** First and last day of the month containing `value`. */
export function monthBounds(value: string): { start: string; end: string } {
  const { y, m } = parse(value);
  return { start: format(y, m, 1), end: format(y, m, daysInMonth(y, m)) };
}
