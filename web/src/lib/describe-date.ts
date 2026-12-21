import { addDays } from "./dates";

/** Works on the server and in the browser: plain string maths on calendar dates. */
function toDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** "Today", "Yesterday", or "Fri, Dec 18" (with the year when it isn't this year). */
export function describeDate(iso: string, today: string): string {
  if (iso === today) return "Today";
  if (iso === addDays(today, -1)) return "Yesterday";
  if (iso === addDays(today, 1)) return "Tomorrow";
  const sameYear = iso.slice(0, 4) === today.slice(0, 4);
  return toDate(iso).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

/** "Today, Dec 20" / "Yesterday, Dec 19" / "Fri, Dec 18". */
export function describeDateLong(iso: string, today: string): string {
  const short = toDate(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const relative = describeDate(iso, today);
  return relative === "Today" || relative === "Yesterday" || relative === "Tomorrow" ? `${relative}, ${short}` : relative;
}

