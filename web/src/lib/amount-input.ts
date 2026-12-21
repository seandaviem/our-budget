/**
 * Formatting for the amount field while someone types. The server still parses
 * the submitted text with `parseAmountToCents`, which accepts the commas added here.
 */

/** Keeps digits and one decimal point, at most two decimals, and groups thousands: "1234.5" → "1,234.5". */
export function formatAmountTyping(raw: string): string {
  const cleaned = raw.replace(/[^\d.]/g, "");
  if (cleaned === "") return "";
  const dot = cleaned.indexOf(".");
  let whole = dot === -1 ? cleaned : cleaned.slice(0, dot);
  const fraction = dot === -1 ? null : cleaned.slice(dot + 1).replace(/\./g, "").slice(0, 2);
  whole = whole.replace(/^0+(?=\d)/, "");
  if (whole === "" && fraction !== null) whole = "0";
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fraction === null ? grouped : `${grouped}.${fraction}`;
}

/** Tidies the field when it loses focus: "12" → "12.00", "12.5" → "12.50". */
export function finishAmount(formatted: string): string {
  if (formatted === "") return "";
  const [whole, fraction = ""] = formatted.split(".");
  if (whole.replace(/,/g, "") === "0" && fraction.replace(/0/g, "") === "") return formatted;
  return `${whole || "0"}.${fraction.padEnd(2, "0")}`;
}

/** Cents as the field shows them: 123456 → "1,234.56". */
export function centsToField(cents: number): string {
  return formatAmountTyping(`${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`);
}
