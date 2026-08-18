import { NextResponse } from "next/server";
import { PricingTier, Role } from "@prisma/client";
import { withRoleGuard } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { serializeAccount } from "@/lib/jobs/serialize";

export const dynamic = "force-dynamic";

export const GET = withRoleGuard(
  [Role.OPS, Role.ACCOUNTS, Role.ADMIN],
  async () => {
    const accounts = await prisma.account.findMany({
      orderBy: { name: "asc" },
    });
    return NextResponse.json({ accounts: accounts.map(serializeAccount) });
  },
);

type CreateBody = {
  name?: string;
  billingEmail?: string;
  address?: string;
  pricingTier?: string;
  vatTreatment?: string | number;
  bookingNotes?: string | null;
};

export const POST = withRoleGuard([Role.OPS, Role.ADMIN], async (request) => {
  let body: CreateBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const name = String(body.name ?? "").trim();
  const address = String(body.address ?? "").trim();
  const billingEmail =
    String(body.billingEmail ?? "").trim() ||
    `onboarding-pending+${Date.now()}@internal.samedaycourier`;
  const tierRaw = String(body.pricingTier ?? "NEW").toUpperCase();

  if (!name || !address) {
    return NextResponse.json(
      { error: "name and address are required" },
      { status: 400 },
    );
  }
  if (!Object.values(PricingTier).includes(tierRaw as PricingTier)) {
    return NextResponse.json(
      { error: "pricingTier must be OLD, NEW, or HIGHER_LIABILITY" },
      { status: 400 },
    );
  }

  const account = await prisma.account.create({
    data: {
      name,
      billingEmail,
      address,
      pricingTier: tierRaw as PricingTier,
      vatTreatment: body.vatTreatment ?? 20,
      bookingNotes: body.bookingNotes ?? null,
    },
  });

  return NextResponse.json({ account: serializeAccount(account) }, { status: 201 });
});
