"use client";

import { useActionState } from "react";
import { useParams } from "next/navigation";
import {
  acceptInvite,
  verifyInviteEmail,
  type InviteActionState,
} from "./actions";

export default function InviteAcceptForm({
  name,
  email,
}: {
  name: string;
  email: string;
}) {
  const params = useParams<{ token: string }>();
  const token = params.token;

  const [pwState, pwAction, pwPending] = useActionState(
    acceptInvite,
    null as InviteActionState,
  );
  const [otpState, otpAction, otpPending] = useActionState(
    verifyInviteEmail,
    null as InviteActionState,
  );

  const step =
    otpState?.step === "verify-email" || pwState?.step === "verify-email"
      ? "verify-email"
      : "password";
  const error = otpState?.error ?? pwState?.error;
  const verifyEmail = otpState?.email ?? pwState?.email ?? email;

  if (step === "verify-email") {
    return (
      <form action={otpAction} className="mx-auto flex w-full max-w-sm flex-col gap-4">
        <h1 className="text-2xl font-semibold text-zinc-900">Verify your email</h1>
        <p className="text-sm text-zinc-600">
          Enter the code sent to <span className="font-medium">{verifyEmail}</span>.
        </p>
        <input type="hidden" name="email" value={verifyEmail} />
        <label className="flex flex-col gap-1 text-sm">
          <span>Verification code</span>
          <input
            name="otp"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            className="rounded border border-zinc-300 px-3 py-2"
          />
        </label>
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        <button
          type="submit"
          disabled={otpPending}
          className="rounded bg-zinc-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
        >
          {otpPending ? "Verifying…" : "Verify email"}
        </button>
      </form>
    );
  }

  return (
    <form action={pwAction} className="mx-auto flex w-full max-w-sm flex-col gap-4">
      <h1 className="text-2xl font-semibold text-zinc-900">Set your password</h1>
      <p className="text-sm text-zinc-600">
        Welcome, {name}. Choose a password for <span className="font-medium">{email}</span>.
        An admin never sets or sends your password.
      </p>
      <input type="hidden" name="token" value={token} />
      <label className="flex flex-col gap-1 text-sm">
        <span>Password</span>
        <input
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          className="rounded border border-zinc-300 px-3 py-2"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span>Confirm password</span>
        <input
          name="confirm"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          className="rounded border border-zinc-300 px-3 py-2"
        />
      </label>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      <button
        type="submit"
        disabled={pwPending}
        className="rounded bg-zinc-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
      >
        {pwPending ? "Creating account…" : "Continue"}
      </button>
    </form>
  );
}
