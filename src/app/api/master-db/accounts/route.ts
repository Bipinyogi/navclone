import { NextResponse } from "next/server";
import { PricingTier, Role } from "@prisma/client";
import { withRoleGuard } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { serializeAccount } from "@/lib/jobs/serialize";

export const dynamic = "force-dynamic";

export const GET = withRoleGuard([Role.ADMIN], async () => {
  const accounts = await prisma.account.findMany({ orderBy: { name: "asc" } });
  return NextResponse.json({ accounts: accounts.map(serializeAccount) });
});

export const POST = withRoleGuard([Role.ADMIN], async (request) => {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const name = String(body.name ?? "").trim();
  const billingEmail = String(body.billingEmail ?? "").trim();
  const address = String(body.address ?? "").trim();
  const tierRaw = String(body.pricingTier ?? "NEW").toUpperCase();

  if (!name || !billingEmail || !address) {
    return NextResponse.json(
      { error: "name, billingEmail, and address are required" },
      { status: 400 },
    );
  }
  if (!Object.values(PricingTier).includes(tierRaw as PricingTier)) {
    return NextResponse.json({ error: "Invalid pricingTier" }, { status: 400 });
  }

  const account = await prisma.account.create({
    data: {
      name,
      billingEmail,
      address,
      pricingTier: tierRaw as PricingTier,
      vatTreatment: (body.vatTreatment as string | number | undefined) ?? 20,
      bookingNotes: (body.bookingNotes as string | null | undefined) ?? null,
    },
  });

  return NextResponse.json({ account: serializeAccount(account) }, { status: 201 });
});
