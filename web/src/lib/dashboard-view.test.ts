import { describe, expect, it } from "vitest";
import { readView, viewHref } from "./dashboard-view";

const ID = "3f2b8c1e-9d4a-4b7e-8c2f-1a2b3c4d5e6f";

describe("dashboard view", () => {
  it("reads the URL, dropping a bad card", () => {
    expect(readView({ period: "year", year: "2026", big: "1", card: ID })).toEqual({ period: "year", month: undefined, year: "2026", big: true, card: ID });
    expect(readView({ card: "nope" })).toMatchObject({ big: false, card: undefined });
  });
  it("builds links that keep the choices", () => {
    expect(viewHref("/dashboard", null, { big: false })).toBe("/dashboard");
    expect(viewHref("/dashboard", "month=2026-11", { big: true, card: ID })).toBe(`/dashboard?month=2026-11&big=1&card=${ID}`);
  });
});
