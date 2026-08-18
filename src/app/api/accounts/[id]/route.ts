import { NextResponse } from "next/server";
import { PricingTier, Role } from "@prisma/client";
import { withRoleGuard } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { serializeAccount } from "@/lib/jobs/serialize";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  return withRoleGuard(
    [Role.OPS, Role.ACCOUNTS, Role.ADMIN],
    async () => {
      const { id } = await context.params;
      const account = await prisma.account.findUnique({ where: { id } });
      if (!account) {
        return NextResponse.json({ error: "Account not found" }, { status: 404 });
      }
      return NextResponse.json({ account: serializeAccount(account) });
    },
  )(request);
}

type PatchBody = {
  name?: string;
  billingEmail?: string;
  address?: string;
  pricingTier?: string;
  vatTreatment?: string | number;
  bookingNotes?: string | null;
};

export async function PATCH(request: Request, context: RouteContext) {
  return withRoleGuard([Role.ADMIN], async (req) => {
    const { id } = await context.params;
    const existing = await prisma.account.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Account not found" }, { status: 404 });
    }

    let body: PatchBody;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const data: PatchBody = {};
    if (body.name !== undefined) data.name = String(body.name).trim();
    if (body.billingEmail !== undefined) {
      data.billingEmail = String(body.billingEmail).trim();
    }
    if (body.address !== undefined) data.address = String(body.address).trim();
    if (body.bookingNotes !== undefined) data.bookingNotes = body.bookingNotes;
    if (body.vatTreatment !== undefined) data.vatTreatment = body.vatTreatment;
    if (body.pricingTier !== undefined) {
      const tier = String(body.pricingTier).toUpperCase();
      if (!Object.values(PricingTier).includes(tier as PricingTier)) {
        return NextResponse.json(
          { error: "Invalid pricingTier" },
          { status: 400 },
        );
      }
      data.pricingTier = tier;
    }

    const account = await prisma.account.update({
      where: { id },
      data: data as Parameters<typeof prisma.account.update>[0]["data"],
    });
    return NextResponse.json({ account: serializeAccount(account) });
  })(request);
}

export async function DELETE(request: Request, context: RouteContext) {
  return withRoleGuard([Role.ADMIN], async () => {
    const { id } = await context.params;
    const jobCount = await prisma.job.count({ where: { accountId: id } });
    if (jobCount > 0) {
      return NextResponse.json(
        { error: "Cannot delete account with existing jobs" },
        { status: 409 },
      );
    }
    await prisma.account.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  })(request);
}
