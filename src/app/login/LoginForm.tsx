"use client";

import { useActionState, useState } from "react";
import {
  signInWithEmail,
  verifyDeviceOtp,
  type AuthActionState,
} from "./actions";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";

function EyeIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
      <circle cx="12" cy="12" r="3"/>
    </svg>
  );
}

function EyeOffIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/>
      <line x1="1" y1="1" x2="23" y2="23"/>
    </svg>
  );
}

export default function LoginForm() {
  const [showPassword, setShowPassword] = useState(false);
  const [credState, credAction, credPending] = useActionState(
    signInWithEmail,
    null as AuthActionState,
  );
  const [otpState, otpAction, otpPending] = useActionState(
    verifyDeviceOtp,
    null as AuthActionState,
  );

  const step =
    otpState?.step === "device-otp" || credState?.step === "device-otp"
      ? "device-otp"
      : "credentials";
  const email = otpState?.email ?? credState?.email ?? "";
  const error = otpState?.error ?? credState?.error;

  if (step === "device-otp") {
    return (
      <form action={otpAction} className="flex w-full flex-col gap-5">
        <div>
          <h1 className="font-display text-xl font-semibold text-[var(--color-text)]">
            Verify this device
          </h1>
          <p className="mt-2 text-sm text-[var(--color-text-muted)]">
            New IP or browser detected. Enter the code sent to{" "}
            <span className="font-medium text-[var(--color-text)]">{email}</span>.
          </p>
        </div>
        <FormField label="Verification code" htmlFor="otp">
          <Input
            id="otp"
            name="otp"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
          />
        </FormField>
        {error ? (
          <p className="text-sm text-[var(--color-danger)]" role="alert">
            {error}
          </p>
        ) : null}
        <Button type="submit" disabled={otpPending} className="w-full">
          {otpPending ? "Verifying…" : "Confirm device"}
        </Button>
      </form>
    );
  }

  return (
    <form action={credAction} className="flex w-full flex-col gap-5">
      <div>
        <h1 className="font-display text-xl font-semibold text-[var(--color-text)]">
          Sign in
        </h1>
        <p className="mt-2 text-sm text-[var(--color-text-muted)]">
          Invite-only accounts. Contact Admin if you need access.
        </p>
      </div>
      <FormField label="Email" htmlFor="email">
        <Input
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
        />
      </FormField>
      <FormField label="Password" htmlFor="password">
        <div className="relative">
          <Input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            required
            autoComplete="current-password"
            className="pr-10"
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute inset-y-0 right-0 flex items-center px-3 text-[var(--color-text-subtle)] hover:text-[var(--color-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] focus-visible:ring-inset"
          >
            {showPassword ? <EyeOffIcon /> : <EyeIcon />}
          </button>
        </div>
      </FormField>
      {error ? (
        <p className="text-sm text-[var(--color-danger)]" role="alert">
          {error}
        </p>
      ) : null}
      <Button type="submit" disabled={credPending} className="w-full">
        {credPending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
