"use server";

import { redirect } from "next/navigation";
import { PricingTier, Role } from "@prisma/client";
import { requirePageRole } from "@/lib/auth/page-guards";
import { prisma } from "@/lib/prisma";

export type AccountFormState = {
  error?: string;
  success?: boolean;
} | null;

export async function createAccountAction(
  _prev: AccountFormState,
  formData: FormData,
): Promise<AccountFormState> {
  await requirePageRole(Role.OPS, Role.ADMIN);

  const name = String(formData.get("name") ?? "").trim();
  const address = String(formData.get("address") ?? "").trim();
  const tierRaw = String(formData.get("pricingTier") ?? "").toUpperCase();

  if (!name || !address) {
    return { error: "Name and address are required." };
  }
  if (!Object.values(PricingTier).includes(tierRaw as PricingTier)) {
    return { error: "Select a valid pricing tier." };
  }

  // billingEmail is required in schema; placeholder until Trading Account Onboarding (Section 7.9).
  const billingEmail = `onboarding-pending+${Date.now()}@internal.samedaycourier`;

  await prisma.account.create({
    data: {
      name,
      address,
      pricingTier: tierRaw as PricingTier,
      billingEmail,
    },
  });

  redirect("/jobs?accountCreated=1");
}
