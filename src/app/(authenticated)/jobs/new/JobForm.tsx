"use client";

import { useActionState } from "react";
import Link from "next/link";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { VEHICLE_TYPES } from "@/lib/ui/constants";
import { createJobAction, type JobFormState } from "./actions";

type AccountOption = {
  id: string;
  name: string;
  pricingTier: string;
};

type JobFormProps = {
  accounts: AccountOption[];
};

export default function JobForm({ accounts }: JobFormProps) {
  const [state, action, pending] = useActionState(
    createJobAction,
    null as JobFormState,
  );

  return (
    <form action={action} className="max-w-2xl space-y-8">
      <Notice tone="info" title="Phase 1 — manual quote">
        Quote is entered manually. The pricing engine replaces this in Phase 2.
        Quote (customer-billed) and driver cost (internal) are separate fields —
        never derived from each other.
      </Notice>

      <section className="space-y-4">
        <h2 className="font-display text-sm font-semibold tracking-wide text-[var(--color-text)] uppercase">
          Account
        </h2>
        <FormField
          label="Trading account"
          htmlFor="accountId"
          hint="Account.status is not in the schema — all accounts are listed."
        >
          <Select
            id="accountId"
            name="accountId"
            required
            defaultValue=""
            disabled={accounts.length === 0}
          >
            <option value="" disabled>
              {accounts.length === 0 ? "No accounts yet" : "Select account…"}
            </option>
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name} ({account.pricingTier})
              </option>
            ))}
          </Select>
        </FormField>
        {accounts.length === 0 ? (
          <p className="text-sm text-[var(--color-text-muted)]">
            <Link
              href="/accounts/new"
              className="font-medium text-[var(--color-primary)] underline-offset-2 hover:underline"
            >
              Create an account
            </Link>{" "}
            before booking a job.
          </p>
        ) : null}
      </section>

      <section className="space-y-4">
        <h2 className="font-display text-sm font-semibold tracking-wide text-[var(--color-text)] uppercase">
          Stops
        </h2>
        <FormField label="Collection address" htmlFor="collectionAddress">
          <Input
            id="collectionAddress"
            name="collectionAddress"
            required
            autoComplete="off"
          />
        </FormField>
        <FormField label="Delivery address" htmlFor="deliveryAddress">
          <Input
            id="deliveryAddress"
            name="deliveryAddress"
            required
            autoComplete="off"
          />
        </FormField>
      </section>

      <section className="space-y-4">
        <h2 className="font-display text-sm font-semibold tracking-wide text-[var(--color-text)] uppercase">
          Vehicle &amp; pricing
        </h2>
        <FormField label="Vehicle type" htmlFor="vehicleType">
          <Select id="vehicleType" name="vehicleType" required defaultValue="SWB">
            {VEHICLE_TYPES.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </Select>
        </FormField>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label="Quote (£)"
            htmlFor="quote"
            hint="Customer-billed amount — manual entry in Phase 1."
          >
            <Input
              id="quote"
              name="quote"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              placeholder="0.00"
              className="num"
            />
          </FormField>
          <FormField
            label="Driver cost (£)"
            htmlFor="driverCost"
            hint="Internal cost — separate from quote."
          >
            <Input
              id="driverCost"
              name="driverCost"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              placeholder="0.00"
              className="num"
            />
          </FormField>
        </div>
      </section>

      {state?.error ? (
        <p className="text-sm text-[var(--color-danger)]" role="alert">
          {state.error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3 border-t border-[var(--color-border)] pt-6">
        <Button type="submit" disabled={pending || accounts.length === 0}>
          {pending ? "Creating…" : "Create job"}
        </Button>
        <Link
          href="/jobs"
          className="inline-flex min-h-11 items-center rounded-md px-4 py-2 text-sm font-medium text-[var(--color-text-muted)] hover:text-[var(--color-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-border)]"
        >
          Cancel
        </Link>
      </div>
    </form>
  );
}
