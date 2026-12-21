/** Turns a name into a URL piece: "Dining & Drinks" → "dining-drinks". */
export function slugify(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return slug || "category";
}

/**
 * Gives every category a slug that's unique in its household. Active categories
 * get first claim in their list order, so "Dining" keeps /dashboard/dining even
 * if an archived "Dining" exists (that one becomes dining-2).
 */
export function categorySlugs(rows: { id: string; name: string; archivedAt?: Date | string | null }[]): Map<string, string> {
  const ordered = [...rows.filter((r) => !r.archivedAt), ...rows.filter((r) => r.archivedAt)];
  const taken = new Set<string>();
  const slugs = new Map<string, string>();
  for (const row of ordered) {
    const base = slugify(row.name);
    let slug = base;
    for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
    taken.add(slug);
    slugs.set(row.id, slug);
  }
  return slugs;
}
