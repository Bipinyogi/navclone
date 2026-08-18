/**
 * Pass 2 checkpoint: assertRole + mixed job role sets + orphan mapping.
 * Does not call live Neon Auth (see test:pass2-invite-http for real HTTP).
 *
 * Run: npm run test:pass2-guard
 */
import { Role, type User } from "@prisma/client";
import {
  assertRole,
  authErrorHttpStatus,
  requireAuth,
} from "../src/lib/auth/guards.testing";
import {
  AuthError,
  requireSessionUser,
  type SessionUser,
} from "../src/lib/auth/session";

function fakeSession(role: Role): SessionUser {
  const user = {
    id: "user_ops",
    name: "Ops User",
    email: "ops@example.com",
    role,
    authUserId: "neon_ops",
    createdAt: new Date(),
  } as User;
  return {
    user,
    authUserId: "neon_ops",
    email: user.email,
    role,
  };
}

let failed = 0;

function assert(name: string, ok: boolean, detail?: string) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failed += 1;
}

// Document: same Pass 1 fail-closed entry used by routes / withRoleGuard.
assert(
  "requireAuth is exported from guards.testing (wraps requireSessionUser)",
  typeof requireAuth === "function" && typeof requireSessionUser === "function",
  "Pass 1: Neon session without Prisma authUserId → UNAUTHORIZED",
);

try {
  assertRole(fakeSession(Role.ADMIN), [Role.ADMIN]);
  assert("ADMIN passes assertRole(ADMIN)", true);
} catch {
  assert("ADMIN passes assertRole(ADMIN)", false);
}

try {
  assertRole(fakeSession(Role.OPS), [Role.ADMIN]);
  assert("OPS is rejected for ADMIN-only", false, "should have thrown");
} catch (err) {
  const ok =
    err instanceof AuthError &&
    err.code === "FORBIDDEN" &&
    authErrorHttpStatus(err) === 403;
  assert(
    "OPS is rejected for ADMIN-only → AuthError FORBIDDEN → HTTP 403",
    ok,
    err instanceof Error ? err.message : String(err),
  );
}

try {
  assertRole(fakeSession(Role.ACCOUNTS), [Role.ADMIN]);
  assert("ACCOUNTS is rejected for ADMIN-only", false, "should have thrown");
} catch (err) {
  const ok = err instanceof AuthError && err.code === "FORBIDDEN";
  assert("ACCOUNTS is rejected for ADMIN-only", ok);
}

// Mixed jobs permission matrix (same sets as /api/jobs)
const jobsGet = [Role.OPS, Role.ACCOUNTS, Role.ADMIN] as const;
const jobsPost = [Role.OPS, Role.ADMIN] as const;

for (const role of jobsGet) {
  try {
    assertRole(fakeSession(role), jobsGet);
    assert(`GET /api/jobs allows ${role}`, true);
  } catch {
    assert(`GET /api/jobs allows ${role}`, false);
  }
}

for (const role of [Role.OPS, Role.ADMIN] as const) {
  try {
    assertRole(fakeSession(role), jobsPost);
    assert(`POST /api/jobs allows ${role}`, true);
  } catch {
    assert(`POST /api/jobs allows ${role}`, false);
  }
}

try {
  assertRole(fakeSession(Role.ACCOUNTS), jobsPost);
  assert("POST /api/jobs rejects ACCOUNTS", false, "should have thrown");
} catch (err) {
  const ok =
    err instanceof AuthError &&
    err.code === "FORBIDDEN" &&
    authErrorHttpStatus(err) === 403;
  assert("POST /api/jobs rejects ACCOUNTS → 403", ok);
}

// Orphan / missing session mapping (same codes requireAuth throws)
{
  const unauthorized = new AuthError(
    "UNAUTHORIZED",
    "Authentication required",
  );
  assert(
    "orphan/missing Prisma link → UNAUTHORIZED maps to 401 via authErrorHttpStatus",
    authErrorHttpStatus(unauthorized) === 401,
    "requireAuth() → requireSessionUser() throws this when Neon session has no authUserId-linked Prisma User",
  );
}

console.log(failed === 0 ? "\nAll pass2 guard checks passed." : `\n${failed} failed.`);
process.exit(failed === 0 ? 0 : 1);
