import { NextResponse } from "next/server";
import { Prisma, Role } from "@prisma/client";
import { withRoleGuard } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { stubCalculateEngineTotal } from "@/lib/quotes/pricing-stub";
import { serializeQuote } from "@/lib/quotes/serialize";
import {
  rejectEngineTotalWrite,
  validateQuoteNotConverted,
  validateQuoteOverride,
} from "@/lib/quotes/validation";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  return withRoleGuard(
    [Role.OPS, Role.ACCOUNTS, Role.ADMIN],
    async () => {
      const { id } = await context.params;
      const quote = await prisma.quote.findUnique({ where: { id } });
      if (!quote) {
        return NextResponse.json({ error: "Quote not found" }, { status: 404 });
      }
      return NextResponse.json({ quote: serializeQuote(quote) });
    },
  )(request);
}

type PatchBody = {
  vehicleType?: string;
  collectionPostcode?: string;
  deliveryPostcode?: string;
  collectionAddress?: string;
  deliveryAddress?: string;
  total?: string | number;
  isManualOverride?: boolean;
  overrideReason?: string | null;
};

export async function PATCH(request: Request, context: RouteContext) {
  return withRoleGuard([Role.OPS, Role.ADMIN], async (req) => {
    const { id } = await context.params;
    const quote = await prisma.quote.findUnique({ where: { id } });
    if (!quote) {
      return NextResponse.json({ error: "Quote not found" }, { status: 404 });
    }

    const convertedGate = validateQuoteNotConverted(quote);
    if (!convertedGate.ok) {
      return NextResponse.json(
        { error: convertedGate.error },
        { status: convertedGate.status },
      );
    }

    let body: PatchBody;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const engineTotalGate = rejectEngineTotalWrite(body);
    if (!engineTotalGate.ok) {
      return NextResponse.json(
        { error: engineTotalGate.error },
        { status: engineTotalGate.status },
      );
    }

    const nextVehicleType =
      body.vehicleType !== undefined
        ? String(body.vehicleType).trim()
        : quote.vehicleType;
    const nextCollectionPostcode =
      body.collectionPostcode !== undefined
        ? String(body.collectionPostcode).trim()
        : quote.collectionPostcode;
    const nextDeliveryPostcode =
      body.deliveryPostcode !== undefined
        ? String(body.deliveryPostcode).trim()
        : quote.deliveryPostcode;
    const nextCollectionAddress =
      body.collectionAddress !== undefined
        ? String(body.collectionAddress).trim()
        : quote.collectionAddress;
    const nextDeliveryAddress =
      body.deliveryAddress !== undefined
        ? String(body.deliveryAddress).trim()
        : quote.deliveryAddress;

    const inputsChanged =
      nextVehicleType !== quote.vehicleType ||
      nextCollectionPostcode !== quote.collectionPostcode ||
      nextDeliveryPostcode !== quote.deliveryPostcode;

    let engineTotal = quote.engineTotal;
    let total = quote.total;
    let isManualOverride = quote.isManualOverride;
    let overrideReason = quote.overrideReason;

    // Input changes that affect pricing: re-run stub only when not overridden.
    // If overridden, reject silent engine overwrite (same fail-safe as recalculate).
    if (inputsChanged) {
      if (quote.isManualOverride) {
        return NextResponse.json(
          {
            error:
              "Cannot change pricing inputs while isManualOverride is true — clear the override or recalculate after clearing",
          },
          { status: 409 },
        );
      }
      const account = await prisma.account.findUnique({
        where: { id: quote.accountId },
      });
      engineTotal = stubCalculateEngineTotal({
        vehicleType: nextVehicleType,
        collectionPostcode: nextCollectionPostcode,
        deliveryPostcode: nextDeliveryPostcode,
        pricingTier: account?.pricingTier,
      });
      total = engineTotal;
      isManualOverride = false;
      overrideReason = null;
    }

    if (body.isManualOverride !== undefined) {
      isManualOverride = Boolean(body.isManualOverride);
    }

    if (isManualOverride) {
      if (body.total !== undefined && body.total !== null && body.total !== "") {
        total = new Prisma.Decimal(body.total);
      }
      if (body.overrideReason !== undefined) {
        overrideReason =
          body.overrideReason == null
            ? null
            : String(body.overrideReason).trim() || null;
      }
    } else {
      // Toggle off → total snaps back to engine; clear reason.
      total = engineTotal;
      overrideReason = null;
    }

    const gate = validateQuoteOverride({
      isManualOverride,
      overrideReason,
      total,
      engineTotal,
    });
    if (!gate.ok) {
      return NextResponse.json({ error: gate.error }, { status: gate.status });
    }

    const updated = await prisma.quote.update({
      where: { id },
      data: {
        vehicleType: nextVehicleType,
        collectionPostcode: nextCollectionPostcode,
        deliveryPostcode: nextDeliveryPostcode,
        collectionAddress: nextCollectionAddress,
        deliveryAddress: nextDeliveryAddress,
        engineTotal,
        total,
        isManualOverride,
        overrideReason,
      },
    });

    return NextResponse.json({ quote: serializeQuote(updated) });
  })(request);
}
