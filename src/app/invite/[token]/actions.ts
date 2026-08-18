"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth/server";
import { getRequestDeviceContext } from "@/lib/auth/device";
import { rememberDevice } from "@/lib/auth/known-device";
import { hashInviteToken } from "@/lib/auth/pending-login";
import { createNeonAuthUser } from "@/lib/auth/neon-admin";
import { gateInviteAcceptCreateResult } from "@/lib/auth/invite-gates";

export type InviteActionState = {
  error?: string;
  step?: "password" | "verify-email";
  email?: string;
} | null;

export async function acceptInvite(
  _prev: InviteActionState,
  formData: FormData,
): Promise<InviteActionState> {
  const token = String(formData.get("token") ?? "");
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  if (!token || !password) {
    return { error: "Password is required.", step: "password" };
  }
  if (password !== confirm) {
    return { error: "Passwords do not match.", step: "password" };
  }
  if (password.length < 8) {
    return { error: "Password must be at least 8 characters.", step: "password" };
  }

  const tokenHash = hashInviteToken(token);
  const invite = await prisma.inviteToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!invite || invite.usedAt || invite.expiresAt < new Date()) {
    return { error: "Invite is invalid or expired.", step: "password" };
  }

  const user = invite.user;

  if (user.authUserId) {
    return {
      error: "This invite was already completed. Sign in instead.",
      step: "password",
    };
  }

  // Create Neon Auth credential via Admin API (works with Allow sign-up OFF).
  // NEVER fall back to public signUp / signIn — that can attach an attacker-owned Neon identity.
  const created = await createNeonAuthUser({
    email: user.email,
    name: user.name,
    password,
  });

  const createGate = gateInviteAcceptCreateResult(created);
  if (!createGate.ok) {
    // maySignIn === false: do not call auth.signIn on createUser failure.
    return { error: createGate.error, step: "password" };
  }

  const authUserId = createGate.userId;

  await prisma.user.update({
    where: { id: user.id },
    data: { authUserId },
  });

  await prisma.inviteToken.update({
    where: { id: invite.id },
    data: { usedAt: new Date() },
  });

  // Sign in as the newly created invitee (admin session was cleared by createNeonAuthUser).
  const signIn = await auth.signIn.email({
    email: user.email,
    password,
  });
  if (signIn.error) {
    return {
      error:
        signIn.error.message ||
        "Account was created but sign-in failed. Try signing in from /login, or contact Admin.",
      step: "password",
    };
  }

  // Prefer OTP email verification (works with shared SMTP)
  const send = await auth.emailOtp.sendVerificationOtp({
    email: user.email,
    type: "email-verification",
  });

  if (send.error) {
    // If already verified / auto-signed-in, record device and finish
    const session = await auth.getSession();
    if (session.data?.user) {
      const device = await getRequestDeviceContext();
      await rememberDevice({
        userId: user.id,
        fingerprint: device.fingerprint,
        label: device.label,
        ip: device.ip,
      });
      redirect("/");
    }
    return {
      error: send.error.message || "Could not send verification code.",
      step: "password",
    };
  }

  return { step: "verify-email", email: user.email };
}

export async function verifyInviteEmail(
  _prev: InviteActionState,
  formData: FormData,
): Promise<InviteActionState> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  const otp = String(formData.get("otp") ?? "").trim();

  if (!email || !otp) {
    return { error: "Email and code are required.", step: "verify-email", email };
  }

  const { error } = await auth.emailOtp.verifyEmail({ email, otp });
  if (error) {
    return {
      error: error.message || "Invalid or expired code.",
      step: "verify-email",
      email,
    };
  }

  const appUser = await prisma.user.findUnique({ where: { email } });
  if (!appUser) {
    return { error: "Account not found.", step: "verify-email", email };
  }

  // Fail closed: authUserId must already be set by acceptInvite via admin.createUser.
  // Never silently link a Neon session identity here.
  const session = await auth.getSession();
  const sessionAuthId = session.data?.user?.id;
  if (!appUser.authUserId) {
    return {
      error:
        "Invite was not completed correctly (no linked auth identity). Contact Admin.",
      step: "verify-email",
      email,
    };
  }
  if (sessionAuthId && sessionAuthId !== appUser.authUserId) {
    await auth.signOut();
    return {
      error:
        "Signed-in Neon identity does not match this invite. Contact Admin.",
      step: "verify-email",
      email,
    };
  }

  const device = await getRequestDeviceContext();
  await rememberDevice({
    userId: appUser.id,
    fingerprint: device.fingerprint,
    label: device.label,
    ip: device.ip,
  });

  redirect("/");
}
