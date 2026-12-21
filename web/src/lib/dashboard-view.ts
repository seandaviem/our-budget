/** What the dashboard (and a category page) is showing, read from and written to the URL. */
export type View = {
  period?: string;
  month?: string;
  year?: string;
  /** Count big purchases in spending. */
  big: boolean;
  /** Only this card's entries. */
  card?: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export function readView(params: Record<string, string | string[] | undefined>): View {
  const card = one(params.card);
  return {
    period: one(params.period),
    month: one(params.month),
    year: one(params.year),
    big: one(params.big) === "1",
    card: card && UUID.test(card) ? card : undefined,
  };
}

/**
 * A link to `base` for a period (its query, like "month=2026-11", or null for the
 * current month), keeping the big-purchase and card choices.
 */
export function viewHref(base: string, periodParams: string | null, keep: Pick<View, "big" | "card">): string {
  const parts = [periodParams, keep.big ? "big=1" : null, keep.card ? `card=${keep.card}` : null].filter(Boolean);
  return parts.length ? `${base}?${parts.join("&")}` : base;
}
