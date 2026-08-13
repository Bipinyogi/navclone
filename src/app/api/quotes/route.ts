import { NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { withRoleGuard } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { stubCalculateEngineTotal } from "@/lib/quotes/pricing-stub";
import { serializeQuote } from "@/lib/quotes/serialize";
import { rejectEngineTotalWrite } from "@/lib/quotes/validation";

export const dynamic = "force-dynamic";

export const GET = withRoleGuard(
  [Role.OPS, Role.ACCOUNTS, Role.ADMIN],
  async () => {
    const quotes = await prisma.quote.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return NextResponse.json({ quotes: quotes.map(serializeQuote) });
  },
);

type CreateBody = {
  accountId?: string;
  vehicleType?: string;
  collectionPostcode?: string;
  deliveryPostcode?: string;
  collectionAddress?: string;
  deliveryAddress?: string;
};

export const POST = withRoleGuard(
  [Role.OPS, Role.ADMIN],
  async (request, session) => {
    let body: CreateBody;
    try {
      body = await request.json();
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

    const accountId = String(body.accountId ?? "").trim();
    const vehicleType = String(body.vehicleType ?? "").trim();
    const collectionPostcode = String(body.collectionPostcode ?? "").trim();
    const deliveryPostcode = String(body.deliveryPostcode ?? "").trim();
    const collectionAddress = String(body.collectionAddress ?? "").trim();
    const deliveryAddress = String(body.deliveryAddress ?? "").trim();

    if (
      !accountId ||
      !vehicleType ||
      !collectionPostcode ||
      !deliveryPostcode ||
      !collectionAddress ||
      !deliveryAddress
    ) {
      return NextResponse.json(
        {
          error:
            "accountId, vehicleType, collectionPostcode, deliveryPostcode, collectionAddress, and deliveryAddress are required",
        },
        { status: 400 },
      );
    }

    const account = await prisma.account.findUnique({
      where: { id: accountId },
    });
    if (!account) {
      return NextResponse.json({ error: "Account not found" }, { status: 404 });
    }

    // Stub engine write — TODO(Phase 2): real pricing engine (CLAUDE.md).
    const engineTotal = stubCalculateEngineTotal({
      vehicleType,
      collectionPostcode,
      deliveryPostcode,
      pricingTier: account.pricingTier,
    });

    const quote = await prisma.quote.create({
      data: {
        accountId,
        vehicleType,
        collectionPostcode,
        deliveryPostcode,
        collectionAddress,
        deliveryAddress,
        engineTotal,
        total: engineTotal,
        isManualOverride: false,
        overrideReason: null,
        createdById: session.user.id,
      },
    });

    return NextResponse.json({ quote: serializeQuote(quote) }, { status: 201 });
  },
);
