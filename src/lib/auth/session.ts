import type { Role, User } from "@prisma/client";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth/server";

/** Neon Auth session token cookie (see @neondatabase/auth). */
const NEON_AUTH_SESSION_TOKEN_COOKIE = "__Secure-neon-auth.session_token";

export type SessionUser = {
  /** Prisma app user */
  user: User;
  /** Neon Auth user id */
  authUserId: string;
  email: string;
  role: Role;
};

function isCookieMutationError(err: unknown): boolean {
  return (
    err instanceof Error &&
    err.message.includes("Cookies can only be modified")
  );
}

/**
 * Resolve Neon Auth session → Prisma User (source of truth for OPS/ACCOUNTS/ADMIN).
 * Role gates: `withRoleGuard` in `src/lib/auth/guards.ts` (Pass 2).
 *
 * Linking is fail-closed: we only resolve users that already have authUserId set
 * (invite accept via admin.createUser). Never auto-link by email alone — that let
 * a pre-registered Neon attacker attach to a later Prisma invite row.
 *
 * Read-only in RSC: no session token → null without calling auth.getSession()
 * (upstream get-session may Set-Cookie). Cookie refresh runs in proxy middleware.
 */
export async function getSessionUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  if (!jar.get(NEON_AUTH_SESSION_TOKEN_COOKIE)?.value) {
    return null;
  }

  let session: Awaited<ReturnType<typeof auth.getSession>>["data"];
  try {
    const result = await auth.getSession();
    session = result.data;
  } catch (err) {
    if (isCookieMutationError(err)) {
      return null;
    }
    throw err;
  }

  if (!session?.user?.id || !session.user.email) {
    return null;
  }

  const authUserId = session.user.id;

  const user = await prisma.user.findUnique({ where: { authUserId } });
  if (!user) {
    return null;
  }

  return {
    user,
    authUserId,
    email: user.email,
    role: user.role,
  };
}

export async function requireSessionUser(): Promise<SessionUser> {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    throw new AuthError("UNAUTHORIZED", "Authentication required");
  }
  return sessionUser;
}

export class AuthError extends Error {
  constructor(
    public code: "UNAUTHORIZED" | "FORBIDDEN",
    message: string,
  ) {
    super(message);
    this.name = "AuthError";
  }
}
