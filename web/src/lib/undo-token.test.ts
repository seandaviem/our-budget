import { describe, expect, it } from "vitest";
import { createUndoToken, readUndoToken } from "./undo-token";

const secret = "x".repeat(32);

describe("undo tokens", () => {
  it("round-trips the payload for the same household", () => {
    const token = createUndoToken({ id: "abc" }, "h1", secret, 1000);
    expect(readUndoToken(token, "h1", secret, 2000)).toEqual({ id: "abc" });
  });

  it("rejects another household, an altered body, a wrong secret and an old token", () => {
    const token = createUndoToken({ id: "abc" }, "h1", secret, 1000);
    expect(readUndoToken(token, "h2", secret, 2000)).toBeNull();
    const [body, sig] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ householdId: "h1", issuedAt: 1000, payload: { id: "evil" } })).toString("base64url");
    expect(readUndoToken(`${forged}.${sig}`, "h1", secret, 2000)).toBeNull();
    expect(readUndoToken(`${body}.${sig}`, "h1", "y".repeat(32), 2000)).toBeNull();
    expect(readUndoToken(token, "h1", secret, 1000 + 3 * 60 * 1000)).toBeNull();
    expect(readUndoToken("garbage", "h1", secret, 2000)).toBeNull();
  });
});
