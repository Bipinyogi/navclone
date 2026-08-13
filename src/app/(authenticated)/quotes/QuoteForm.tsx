"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { Notice } from "@/components/ui/Notice";
import { Select } from "@/components/ui/Select";

export type AccountOption = {
  id: string;
  name: string;
  pricingTier: string;
};

export type QuoteFormInitial = {
  id: string;
  accountId: string;
  vehicleType: string;
  collectionPostcode: string;
  deliveryPostcode: string;
  collectionAddress: string;
  deliveryAddress: string;
  engineTotal: string;
  total: string;
  isManualOverride: boolean;
  overrideReason: string | null;
  convertedJobId: string | null;
};

type QuoteFormProps = {
  accounts: AccountOption[];
  initial?: QuoteFormInitial;
};

export function QuoteForm({ accounts, initial }: QuoteFormProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [accountId, setAccountId] = useState(initial?.accountId ?? "");
  const [vehicleType, setVehicleType] = useState(
    initial?.vehicleType ?? "VAN",
  );
  const [collectionPostcode, setCollectionPostcode] = useState(
    initial?.collectionPostcode ?? "",
  );
  const [deliveryPostcode, setDeliveryPostcode] = useState(
    initial?.deliveryPostcode ?? "",
  );
  const [collectionAddress, setCollectionAddress] = useState(
    initial?.collectionAddress ?? "",
  );
  const [deliveryAddress, setDeliveryAddress] = useState(
    initial?.deliveryAddress ?? "",
  );
  const [engineTotal, setEngineTotal] = useState(initial?.engineTotal ?? "");
  const [total, setTotal] = useState(initial?.total ?? "");
  const [isManualOverride, setIsManualOverride] = useState(
    initial?.isManualOverride ?? false,
  );
  const [overrideReason, setOverrideReason] = useState(
    initial?.overrideReason ?? "",
  );
  const converted = Boolean(initial?.convertedJobId);
  const isEdit = Boolean(initial);

  async function createQuote() {
    setError(null);
    const res = await fetch("/api/quotes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        accountId,
        vehicleType,
        collectionPostcode,
        deliveryPostcode,
        collectionAddress,
        deliveryAddress,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Failed to create quote");
      return;
    }
    router.push(`/quotes/${data.quote.id}`);
    router.refresh();
  }

  async function savePatch(patch: Record<string, unknown>) {
    if (!initial) return false;
    setError(null);
    const res = await fetch(`/api/quotes/${initial.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Failed to update quote");
      return false;
    }
    setEngineTotal(data.quote.engineTotal);
    setTotal(data.quote.total);
    setIsManualOverride(data.quote.isManualOverride);
    setOverrideReason(data.quote.overrideReason ?? "");
    router.refresh();
    return true;
  }

  async function recalculate() {
    if (!initial) return;
    setError(null);
    const res = await fetch(`/api/quotes/${initial.id}/recalculate`, {
      method: "POST",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Recalculate failed");
      return;
    }
    setEngineTotal(data.quote.engineTotal);
    setTotal(data.quote.total);
    router.refresh();
  }

  async function convertToJob() {
    if (!initial) return;
    setError(null);
    const res = await fetch(`/api/quotes/${initial.id}/convert-to-job`, {
      method: "POST",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Convert failed");
      return;
    }
    router.push(`/jobs/${data.job.id}`);
    router.refresh();
  }

  function onToggleOverride(next: boolean) {
    if (!initial || converted) return;
    startTransition(async () => {
      if (next) {
        setIsManualOverride(true);
      } else {
        await savePatch({ isManualOverride: false });
      }
    });
  }

  function onSaveOverride() {
    if (!initial || converted) return;
    startTransition(async () => {
      await savePatch({
        isManualOverride: true,
        total,
        overrideReason,
      });
    });
  }

  function onInputsBlur() {
    if (!initial || converted || isManualOverride) return;
    startTransition(async () => {
      await savePatch({
        vehicleType,
        collectionPostcode,
        deliveryPostcode,
        collectionAddress,
        deliveryAddress,
      });
    });
  }

  return (
    <div className="flex max-w-xl flex-col gap-6">
      <Notice tone="info" title="Phase 2 pricing stub">
        Engine total is written by a deterministic placeholder — not the real
        rate tables. Real calculation lands in Phase 2 (CLAUDE.md).
      </Notice>

      {error ? (
        <Notice tone="warning" title="Could not save">
          {error}
        </Notice>
      ) : null}

      {converted ? (
        <Notice tone="success" title="Converted">
          This quote is linked to a job.{" "}
          <a
            href={`/jobs/${initial?.convertedJobId}`}
            className="underline"
          >
            Open job
          </a>
          . Pricing is locked on the quote.
        </Notice>
      ) : null}

      <FormField label="Account" htmlFor="accountId">
        <Select
          id="accountId"
          value={accountId}
          disabled={isEdit || converted}
          onChange={(e) => setAccountId(e.target.value)}
        >
          <option value="">Select account…</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} ({a.pricingTier})
            </option>
          ))}
        </Select>
      </FormField>

      <FormField label="Vehicle type" htmlFor="vehicleType">
        <Input
          id="vehicleType"
          value={vehicleType}
          disabled={converted || isManualOverride}
          onChange={(e) => setVehicleType(e.target.value)}
          onBlur={onInputsBlur}
        />
      </FormField>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Collection postcode" htmlFor="collectionPostcode">
          <Input
            id="collectionPostcode"
            value={collectionPostcode}
            disabled={converted || isManualOverride}
            onChange={(e) => setCollectionPostcode(e.target.value)}
            onBlur={onInputsBlur}
          />
        </FormField>
        <FormField label="Delivery postcode" htmlFor="deliveryPostcode">
          <Input
            id="deliveryPostcode"
            value={deliveryPostcode}
            disabled={converted || isManualOverride}
            onChange={(e) => setDeliveryPostcode(e.target.value)}
            onBlur={onInputsBlur}
          />
        </FormField>
      </div>

      <FormField label="Collection address" htmlFor="collectionAddress">
        <Input
          id="collectionAddress"
          value={collectionAddress}
          disabled={converted}
          onChange={(e) => setCollectionAddress(e.target.value)}
          onBlur={onInputsBlur}
        />
      </FormField>
      <FormField label="Delivery address" htmlFor="deliveryAddress">
        <Input
          id="deliveryAddress"
          value={deliveryAddress}
          disabled={converted}
          onChange={(e) => setDeliveryAddress(e.target.value)}
          onBlur={onInputsBlur}
        />
      </FormField>

      {!isEdit ? (
        <Button
          type="button"
          disabled={pending || !accountId}
          onClick={() => startTransition(() => createQuote())}
        >
          Create quote
        </Button>
      ) : (
        <>
          <FormField
            label="Engine total (£)"
            htmlFor="engineTotal"
            hint="Read-only — written by pricing stub / engine on recalculate."
          >
            <Input id="engineTotal" value={engineTotal} readOnly disabled />
          </FormField>

          <label className="flex items-center gap-3 text-sm text-[var(--color-text)]">
            <input
              type="checkbox"
              className="size-4"
              checked={isManualOverride}
              disabled={converted || pending}
              onChange={(e) => onToggleOverride(e.target.checked)}
            />
            Manual override
          </label>

          <FormField
            label="Quoted total (£)"
            htmlFor="total"
            hint={
              isManualOverride
                ? "Editable while override is on — must differ from engine total."
                : "Matches engine total unless override is on."
            }
          >
            <Input
              id="total"
              value={total}
              readOnly={!isManualOverride || converted}
              disabled={!isManualOverride || converted || pending}
              onChange={(e) => setTotal(e.target.value)}
            />
          </FormField>

          {isManualOverride ? (
            <FormField
              label="Override reason"
              htmlFor="overrideReason"
              hint="Required when override is on."
            >
              <Input
                id="overrideReason"
                value={overrideReason}
                disabled={converted || pending}
                onChange={(e) => setOverrideReason(e.target.value)}
              />
            </FormField>
          ) : null}

          <div className="flex flex-wrap gap-3">
            {isManualOverride && !converted ? (
              <Button
                type="button"
                disabled={pending}
                onClick={onSaveOverride}
              >
                Save override
              </Button>
            ) : null}
            <Button
              type="button"
              variant="secondary"
              disabled={pending || converted || isManualOverride}
              onClick={() => startTransition(() => recalculate())}
            >
              Recalculate
            </Button>
            <Button
              type="button"
              disabled={pending || converted}
              onClick={() => startTransition(() => convertToJob())}
            >
              Convert to job
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
