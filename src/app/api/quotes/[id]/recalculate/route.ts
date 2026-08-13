import { NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { withRoleGuard } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { stubCalculateEngineTotal } from "@/lib/quotes/pricing-stub";
import { serializeQuote } from "@/lib/quotes/serialize";
import {
  validateQuoteNotConverted,
  validateRecalculateAllowed,
} from "@/lib/quotes/validation";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Always writes engineTotal fresh from the pricing engine (stub until Phase 2).
 * Rejects if isManualOverride is true — does not silently overwrite total.
 */
export async function POST(request: Request, context: RouteContext) {
  return withRoleGuard([Role.OPS, Role.ADMIN], async () => {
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

    const overrideGate = validateRecalculateAllowed(quote);
    if (!overrideGate.ok) {
      return NextResponse.json(
        { error: overrideGate.error },
        { status: overrideGate.status },
      );
    }

    const account = await prisma.account.findUnique({
      where: { id: quote.accountId },
    });

    // TODO(Phase 2): real pricing engine per CLAUDE.md — do not invent CX multipliers.
    const engineTotal = stubCalculateEngineTotal({
      vehicleType: quote.vehicleType,
      collectionPostcode: quote.collectionPostcode,
      deliveryPostcode: quote.deliveryPostcode,
      pricingTier: account?.pricingTier,
    });

    const updated = await prisma.quote.update({
      where: { id },
      data: {
        engineTotal,
        // No active override → keep total in sync with engine.
        total: engineTotal,
      },
    });

    return NextResponse.json({ quote: serializeQuote(updated) });
  })(request);
}
