"use client";

import { useActionState } from "react";
import Link from "next/link";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { PRICING_TIER_LABELS } from "@/lib/ui/constants";
import {
  createAccountAction,
  type AccountFormState,
} from "./actions";

export default function AccountForm() {
  const [state, action, pending] = useActionState(
    createAccountAction,
    null as AccountFormState,
  );

  return (
    <form action={action} className="max-w-lg space-y-6">
      <Notice tone="warning" title="Simplified account creation">
        This is a minimal Phase 1 form for demo purposes only. Full Trading
        Account Onboarding (payment-gated, Section 7.9) is not built — billing
        email and VAT details will be collected in that flow.
        {/* Account.status is not in the schema — all accounts are selectable for jobs. */}
      </Notice>

      <FormField label="Account name" htmlFor="name">
        <Input id="name" name="name" required autoComplete="organization" />
      </FormField>

      <FormField label="Address" htmlFor="address">
        <Input id="address" name="address" required autoComplete="street-address" />
      </FormField>

      <FormField
        label="Pricing tier"
        htmlFor="pricingTier"
        hint="Determines which rate sheet applies in Phase 2."
      >
        <Select id="pricingTier" name="pricingTier" required defaultValue="NEW">
          {Object.entries(PRICING_TIER_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </FormField>

      {state?.error ? (
        <p className="text-sm text-[var(--color-danger)]" role="alert">
          {state.error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3 border-t border-[var(--color-border)] pt-6">
        <Button type="submit" disabled={pending}>
          {pending ? "Creating…" : "Create account"}
        </Button>
        <Link
          href="/dashboard"
          className="inline-flex min-h-11 items-center rounded-md px-4 py-2 text-sm font-medium text-[var(--color-text-muted)] hover:text-[var(--color-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-border)]"
        >
          Cancel
        </Link>
      </div>
    </form>
  );
}
