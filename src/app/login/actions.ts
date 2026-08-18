"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth/server";
import { getRequestDeviceContext } from "@/lib/auth/device";
import {
  clearPendingLogin,
  getPendingLogin,
  setPendingLogin,
} from "@/lib/auth/pending-login";
import { findKnownDevice, rememberDevice } from "@/lib/auth/known-device";
import { gateLoginRequiresAuthUserId } from "@/lib/auth/invite-gates";

export type AuthActionState = {
  error?: string;
  step?: "credentials" | "device-otp";
  email?: string;
} | null;

export async function signInWithEmail(
  _prev: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    return { error: "Email and password are required.", step: "credentials" };
  }

  const appUser = await prisma.user.findUnique({ where: { email } });
  if (!appUser) {
    return {
      error: "No provisioned account for this email. Ask an Admin for an invite.",
      step: "credentials",
    };
  }

  // Fail closed: invite must complete (admin.createUser → authUserId) before login linking.
  // Never attach a Neon identity to a Prisma row that has not finished invite accept.
  const authIdGate = gateLoginRequiresAuthUserId(appUser.authUserId);
  if (!authIdGate.ok) {
    return { error: authIdGate.error, step: "credentials" };
  }

  const { data, error } = await auth.signIn.email({ email, password });
  if (error) {
    return {
      error: error.message || "Invalid email or password.",
      step: "credentials",
    };
  }

  const authUserId = data?.user?.id;
  if (authUserId && authUserId !== appUser.authUserId) {
    await auth.signOut();
    return {
      error:
        "Signed-in Neon identity does not match this account. Contact Admin.",
      step: "credentials",
    };
  }

  const device = await getRequestDeviceContext();
  const known = await findKnownDevice(appUser.id, device.fingerprint);

  if (known) {
    await rememberDevice({
      userId: appUser.id,
      fingerprint: device.fingerprint,
      label: device.label,
      ip: device.ip,
    });
    redirect("/dashboard");
  }

  // Unrecognized device — revoke session, challenge with Email OTP
  await setPendingLogin({
    email,
    userId: appUser.id,
    fingerprint: device.fingerprint,
    ip: device.ip,
    label: device.label,
  });
  await auth.signOut();

  const otp = await auth.emailOtp.sendVerificationOtp({
    email,
    type: "sign-in",
  });

  if (otp.error) {
    await clearPendingLogin();
    return {
      error:
        otp.error.message ||
        "Could not send device verification code. Check Neon Auth Email OTP settings.",
      step: "credentials",
    };
  }

  return {
    step: "device-otp",
    email,
    error: undefined,
  };
}

export async function verifyDeviceOtp(
  _prev: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const otp = String(formData.get("otp") ?? "").trim();
  const pending = await getPendingLogin();

  if (!pending) {
    return {
      error: "Device verification expired. Sign in again.",
      step: "credentials",
    };
  }

  if (!otp) {
    return {
      error: "Enter the code from your email.",
      step: "device-otp",
      email: pending.email,
    };
  }

  const { error } = await auth.signIn.emailOtp({
    email: pending.email,
    otp,
  });

  if (error) {
    return {
      error: error.message || "Invalid or expired code.",
      step: "device-otp",
      email: pending.email,
    };
  }

  await rememberDevice({
    userId: pending.userId,
    fingerprint: pending.fingerprint,
    label: pending.label,
    ip: pending.ip,
  });
  await clearPendingLogin();
  redirect("/");
}

export async function signOutAction() {
  await clearPendingLogin();
  await auth.signOut();
  redirect("/login");
}
