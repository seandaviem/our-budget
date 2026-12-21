/**
 * Splitting money evenly in whole cents. The first share (yours, the payer's) takes any
 * leftover cents, so the people paying you back owe the same round amount.
 */
export function evenShares(totalCents: number, ways: number): number[] {
  if (!Number.isSafeInteger(totalCents) || totalCents <= 0) throw new Error(`Not a positive amount: ${totalCents}`);
  if (!Number.isInteger(ways) || ways < 1) throw new Error(`Not a whole number of ways: ${ways}`);
  const each = Math.floor(totalCents / ways);
  return [totalCents - each * (ways - 1), ...Array.from({ length: ways - 1 }, () => each)];
}

/** What's left to assign when parts don't yet add up to the total (negative when over). */
export function remainingCents(totalCents: number, parts: readonly (number | null)[]): number {
  return parts.reduce<number>((left, part) => left - (part ?? 0), totalCents);
}
