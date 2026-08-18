/**
 * Test / script helpers for guard behaviour — NOT for route handlers.
 *
 * DO NOT import this module from `src/app/api/**`.
 * Route handlers: import ONLY `withRoleGuard` from `@/lib/auth/guards`.
 */
export {
  assertRole,
  authErrorHttpStatus,
  requireAuth,
  requireRole,
} from "@/lib/auth/guards-core";
