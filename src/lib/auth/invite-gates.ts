/**
 * Fail-closed invite/login decision helpers (pure).
 * Used by API/actions and by scripts/repro-invite-collision.ts.
 */

import {
  isNeonRateLimitMessage,
  NEON_AUTH_RATE_LIMIT_USER_MESSAGE,
  type CreateNeonAuthUserResult,
  type NeonAuthUserLookup,
} from "@/lib/auth/neon-admin";

export const EMAIL_ALREADY_REGISTERED_NEON =
  "This email is already registered in Neon Auth. Contact an Admin to delete the orphan Neon Auth user (or invite a different email). Do not retry with a guessed password.";

export const ORPHAN_NEON_INVITE_CREATE =
  "A Neon Auth identity already exists for this email. Delete that orphan user in Neon Console (Auth → Users) before inviting, or use a different email.";

/** Invite create: refuse when Neon Auth already has the email. */
export function gateInviteCreateNeonLookup(
  lookup: NeonAuthUserLookup,
):
  | { ok: true }
  | { ok: false; status: 409 | 503; error: string; neonAuthUserId?: string } {
  if ("error" in lookup) {
    return {
      ok: false,
      status: 503,
      error: isNeonRateLimitMessage(lookup.error)
        ? NEON_AUTH_RATE_LIMIT_USER_MESSAGE
        : lookup.error,
    };
  }
  if (lookup.exists) {
    return {
      ok: false,
      status: 409,
      error: ORPHAN_NEON_INVITE_CREATE,
      neonAuthUserId: lookup.userId,
    };
  }
  return { ok: true };
}

/**
 * Invite accept after createNeonAuthUser:
 * - on failure → do NOT signIn (no silent link to attacker-owned identity)
 * - on success → caller may signIn as the new user
 */
export function gateInviteAcceptCreateResult(
  created: CreateNeonAuthUserResult,
):
  | { ok: true; userId: string; maySignIn: true }
  | { ok: false; error: string; maySignIn: false; alreadyExists?: boolean } {
  if ("userId" in created) {
    return { ok: true, userId: created.userId, maySignIn: true };
  }
  if (created.alreadyExists) {
    return {
      ok: false,
      error: EMAIL_ALREADY_REGISTERED_NEON,
      maySignIn: false,
      alreadyExists: true,
    };
  }
  return {
    ok: false,
    error: isNeonRateLimitMessage(created.error)
      ? NEON_AUTH_RATE_LIMIT_USER_MESSAGE
      : created.error || "Could not create account.",
    maySignIn: false,
  };
}

/** Login: refuse when Prisma row has no authUserId (invite incomplete). */
export function gateLoginRequiresAuthUserId(
  authUserId: string | null | undefined,
): { ok: true } | { ok: false; error: string } {
  if (!authUserId) {
    return {
      ok: false,
      error:
        "Invite not completed yet. Open the invite link from your email to set a password first.",
    };
  }
  return { ok: true };
}
