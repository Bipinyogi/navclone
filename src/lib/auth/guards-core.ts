/**
 * Low-level guard primitives — used by `withRoleGuard` and test scripts only.
 *
 * DO NOT import this module from `src/app/api/**` route handlers.
 * Routes must import ONLY `withRoleGuard` from `@/lib/auth/guards`.
 */
import type { Role } from "@prisma/client";
import {
  AuthError,
  requireSessionUser,
  type SessionUser,
} from "@/lib/auth/session";

/** @internal Not for route handlers — use `withRoleGuard` from `@/lib/auth/guards`. */
export async function requireAuth(): Promise<SessionUser> {
  return requireSessionUser();
}

/** @internal Not for route handlers — use `withRoleGuard` from `@/lib/auth/guards`. */
export function assertRole(
  session: SessionUser,
  allowed: readonly Role[],
): SessionUser {
  if (!allowed.includes(session.role)) {
    throw new AuthError(
      "FORBIDDEN",
      `Requires role: ${allowed.join(" or ")}`,
    );
  }
  return session;
}

/** @internal Not for route handlers — use `withRoleGuard` from `@/lib/auth/guards`. */
export async function requireRole(
  ...allowed: Role[]
): Promise<SessionUser> {
  if (allowed.length === 0) {
    throw new Error("requireRole requires at least one Role");
  }
  const session = await requireAuth();
  return assertRole(session, allowed);
}

/** @internal HTTP status mapping for AuthError (tests + withRoleGuard). */
export function authErrorHttpStatus(
  err: AuthError,
): 401 | 403 {
  return err.code === "UNAUTHORIZED" ? 401 : 403;
}
