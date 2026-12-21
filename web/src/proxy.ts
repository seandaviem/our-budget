import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";

/**
 * Optimistic redirect only: checks that a session cookie exists so signed-out
 * visitors go straight to sign-in. Real checks happen on the server in
 * `requireHousehold()`, which validates the session and membership.
 */
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) {
    const url = new URL("/sign-in", request.url);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/dashboard/:path*", "/activity/:path*", "/add/:path*", "/recurring/:path*", "/settings/:path*", "/onboarding/:path*"],
};
