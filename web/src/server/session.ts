import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/db/client";
import { auth } from "@/lib/auth";
import { resolveHousehold } from "./households";
import type { HouseholdContext } from "./scope";

/** The current Better Auth session, read once per request. */
export const getSession = cache(async () => auth.api.getSession({ headers: await headers() }));

/** The signed-in user, or a redirect to sign in. */
export async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  return session;
}

/**
 * The single entry point for household-scoped work: signed in, a member of a
 * household (re-checked in the database), or redirected to sign in / onboarding.
 */
export const requireHousehold = cache(async (): Promise<HouseholdContext> => {
  const session = await requireUser();
  const ctx = await resolveHousehold(db, session.user.id, session.session.activeOrganizationId);
  if (!ctx) redirect("/onboarding");
  return ctx;
});
