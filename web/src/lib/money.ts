/**
 * Money is stored and computed as integer cents. These helpers are the only
 * place amounts cross between text and numbers.
 */

const MAX_CENTS = 2_000_000_000; // fits Postgres integer with room to spare

const AMOUNT_PATTERN = /^\d+(\.\d{1,2})?$/;

/**
 * Parses a user-typed amount ("12", "12.5", "$1,234.56") into cents.
 * Returns null for anything that isn't a positive amount with at most two decimals.
 */
export function parseAmountToCents(input: string): number | null {
  const cleaned = input.trim().replace(/^\$/, "").replaceAll(",", "");
  if (!AMOUNT_PATTERN.test(cleaned)) return null;
  const [whole, fraction = ""] = cleaned.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > MAX_CENTS) return null;
  return cents;
}

/**
 * Converts a legacy floating-point dollar amount to cents, rounding once.
 * Used by the migration from the old app's `Float` columns.
 */
export function dollarsToCents(dollars: number): number {
  if (!Number.isFinite(dollars)) throw new Error(`Not a finite amount: ${dollars}`);
  return Math.round(dollars * 100);
}

const formatters = new Map<string, Intl.NumberFormat>();

export function formatCents(cents: number, currency = "USD", locale = "en-US"): string {
  const key = `${locale}:${currency}`;
  let fmt = formatters.get(key);
  if (!fmt) {
    fmt = new Intl.NumberFormat(locale, { style: "currency", currency });
    formatters.set(key, fmt);
  }
  return fmt.format(cents / 100);
}

/** Cents as a plain decimal string for form fields, e.g. 123456 → "1234.56". */
export function centsToInput(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

export function sumCents(values: readonly number[]): number {
  return values.reduce((total, v) => total + v, 0);
}
