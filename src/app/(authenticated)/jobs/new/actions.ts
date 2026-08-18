"use server";

import { redirect } from "next/navigation";
import { Role, StopType } from "@prisma/client";
import { requirePageRole } from "@/lib/auth/page-guards";
import { prisma } from "@/lib/prisma";
import { generateDocketRef } from "@/lib/jobs/docket-ref";

export type JobFormState = {
  error?: string;
} | null;

function parseMoney(value: FormDataEntryValue | null): string | null {
  if (value == null) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) {
    return "__invalid__";
  }
  return raw;
}

export async function createJobAction(
  _prev: JobFormState,
  formData: FormData,
): Promise<JobFormState> {
  const session = await requirePageRole(Role.OPS, Role.ADMIN);

  // Convert-to-job is the only writer of engineQuote (Phase 1 direct create stays null).
  if (formData.has("engineQuote")) {
    return {
      error:
        "engineQuote is immutable and can only be set via quote convert-to-job",
    };
  }

  const accountId = String(formData.get("accountId") ?? "").trim();
  const vehicleType = String(formData.get("vehicleType") ?? "").trim();
  const collectionAddress = String(formData.get("collectionAddress") ?? "").trim();
  const deliveryAddress = String(formData.get("deliveryAddress") ?? "").trim();
  const quoteRaw = parseMoney(formData.get("quote"));
  const driverCostRaw = parseMoney(formData.get("driverCost"));

  if (quoteRaw === "__invalid__" || driverCostRaw === "__invalid__") {
    return { error: "Quote and driver cost must be valid numbers (or empty)." };
  }

  if (!accountId || !vehicleType) {
    return { error: "Select an account and vehicle type." };
  }
  if (!collectionAddress || !deliveryAddress) {
    return { error: "Collection and delivery addresses are required." };
  }

  const account = await prisma.account.findUnique({ where: { id: accountId } });
  if (!account) {
    return { error: "Selected account was not found." };
  }

  const docketRef = await generateDocketRef();

  await prisma.job.create({
    data: {
      docketRef,
      accountId,
      vehicleType,
      quote: quoteRaw,
      driverCost: driverCostRaw,
      createdById: session.user.id,
      stops: {
        create: [
          {
            sequenceOrder: 1,
            type: StopType.COLLECTION,
            address: collectionAddress,
          },
          {
            sequenceOrder: 2,
            type: StopType.DELIVERY,
            address: deliveryAddress,
          },
        ],
      },
    },
  });

  redirect("/jobs?created=1");
}
