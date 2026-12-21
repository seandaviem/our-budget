import { addDays, type Cadence } from "./dates";

const UNIT: Record<Cadence, [string, string]> = { weekly: ["week", "weeks"], monthly: ["month", "months"], yearly: ["year", "years"] };

/** "Every month", "Every 2 weeks". */
export function describeCadence(cadence: Cadence, interval: number): string {
  const [one, many] = UNIT[cadence];
  return interval === 1 ? `Every ${one}` : `Every ${interval} ${many}`;
}

export function unitLabel(cadence: Cadence, interval: number): string {
  const [one, many] = UNIT[cadence];
  return interval === 1 ? one : many;
}

/** Whether a rule's next date falls within the next `days` days (after today). */
export function isComingUp(nextDueDate: string, today: string, days = 31): boolean {
  return nextDueDate > today && nextDueDate <= addDays(today, days);
}
