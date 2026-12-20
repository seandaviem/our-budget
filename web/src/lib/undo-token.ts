import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * A short-lived, signed copy of something that was just deleted, so the browser can
 * hand it back for "Undo" without being able to forge or alter what gets restored.
 */

const MAX_AGE_MS = 2 * 60 * 1000;

type Envelope<T> = { householdId: string; issuedAt: number; payload: T };

function sign(body: string, secret: string): string {
  return createHmac("sha256", secret).update(body).digest("base64url");
}

export function createUndoToken<T>(payload: T, householdId: string, secret: string, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ householdId, issuedAt: now, payload } satisfies Envelope<T>)).toString("base64url");
  return `${body}.${sign(body, secret)}`;
}

/** Returns the payload, or null when the token is altered, expired or from another household. */
export function readUndoToken<T>(token: string, householdId: string, secret: string, now = Date.now()): T | null {
  const [body, signature, extra] = token.split(".");
  if (!body || !signature || extra !== undefined) return null;
  const expected = Buffer.from(sign(body, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  let envelope: Envelope<T>;
  try {
    envelope = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (envelope.householdId !== householdId) return null;
  if (!(now - envelope.issuedAt >= 0 && now - envelope.issuedAt <= MAX_AGE_MS)) return null;
  return envelope.payload;
}
