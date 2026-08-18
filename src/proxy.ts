import { auth } from "@/lib/auth/server";

/**
 * Neon Auth session refresh for app pages that call `getSessionUser()` in RSC.
 * Cookie writes belong here (proxy/middleware), not in Server Components.
 * Do NOT use this as Section 2 authorization — Pass 2 adds requireRole on APIs.
 */
export default auth.middleware({
  loginUrl: "/login",
});

export const config = {
  matcher: [
    "/",
    "/dashboard/:path*",
    "/jobs/:path*",
    "/quotes/:path*",
    "/accounts/:path*",
    "/admin/:path*",
  ],
};
