import { NextResponse } from "next/server";
import type { Role } from "@prisma/client";
import { AuthError, type SessionUser } from "@/lib/auth/session";
import {
  authErrorHttpStatus,
  requireRole,
} from "@/lib/auth/guards-core";

/**
 * ROUTE HANDLERS (`src/app/api/**`): `withRoleGuard` is the ONLY export from this
 * module you should import. Do not import `guards-core.ts` or `guards.testing.ts`
 * in route files — use the wrapper so check-then-act and 401/403 mapping cannot
 * be forgotten.
 *
 * @example
 * export const POST = withRoleGuard([Role.ADMIN], async (request, session) => { ... });
 */
export type GuardedHandler = (
  request: Request,
  session: SessionUser,
) => Promise<Response> | Response;

/**
 * Wrap a route handler: assert role before calling handler.
 * AuthError → 401/403 JSON. Unexpected errors are rethrown (fail-closed; never call handler).
 *
 * This is the only sanctioned pattern for API route protection.
 */
export function withRoleGuard(
  allowedRoles: readonly Role[],
  handler: GuardedHandler,
): (request: Request) => Promise<Response> {
  if (allowedRoles.length === 0) {
    throw new Error("withRoleGuard requires at least one Role");
  }
  return async (request: Request) => {
    let session: SessionUser;
    try {
      session = await requireRole(...allowedRoles);
    } catch (err) {
      if (err instanceof AuthError) {
        return NextResponse.json(
          { error: err.message },
          { status: authErrorHttpStatus(err) },
        );
      }
      throw err;
    }
    return handler(request, session);
  };
}
