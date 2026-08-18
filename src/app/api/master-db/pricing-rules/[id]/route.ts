import { NextResponse } from "next/server";
import { PricingTier, Role } from "@prisma/client";
import { withRoleGuard } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { serializePricingRule } from "@/lib/jobs/serialize";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  return withRoleGuard([Role.ADMIN], async () => {
    const { id } = await context.params;
    const rule = await prisma.pricingRule.findUnique({ where: { id } });
    if (!rule) {
      return NextResponse.json({ error: "PricingRule not found" }, { status: 404 });
    }
    return NextResponse.json({ pricingRule: serializePricingRule(rule) });
  })(request);
}

export async function PATCH(request: Request, context: RouteContext) {
  return withRoleGuard([Role.ADMIN], async (req) => {
    const { id } = await context.params;
    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const data: Record<string, unknown> = {};
    if (body.tier !== undefined) {
      const tier = String(body.tier).toUpperCase();
      if (!Object.values(PricingTier).includes(tier as PricingTier)) {
        return NextResponse.json({ error: "Invalid tier" }, { status: 400 });
      }
      data.tier = tier;
    }
    if (body.vehicleType !== undefined) {
      data.vehicleType = String(body.vehicleType).trim();
    }
    if (body.mileBandMin !== undefined) data.mileBandMin = Number(body.mileBandMin);
    if (body.mileBandMax !== undefined) {
      data.mileBandMax = body.mileBandMax == null ? null : Number(body.mileBandMax);
    }
    for (const key of [
      "baseRate",
      "perMileRate",
      "londonSurcharge",
      "centralLondonSurcharge",
      "overnightHoldSurcharge",
      "weekendHoldSurcharge",
      "weekendJobSurcharge",
      "multiDropSurcharge",
      "handballSurcharge",
      "cxFallbackMultiplier",
    ]) {
      if (key in body) data[key] = body[key];
    }

    const rule = await prisma.pricingRule.update({
      where: { id },
      data: data as Parameters<typeof prisma.pricingRule.update>[0]["data"],
    });
    return NextResponse.json({ pricingRule: serializePricingRule(rule) });
  })(request);
}

export async function DELETE(request: Request, context: RouteContext) {
  return withRoleGuard([Role.ADMIN], async () => {
    const { id } = await context.params;
    await prisma.pricingRule.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  })(request);
}
