import { NextResponse } from "next/server";
import { PricingTier, Role } from "@prisma/client";
import { withRoleGuard } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { serializePricingRule } from "@/lib/jobs/serialize";

export const dynamic = "force-dynamic";

export const GET = withRoleGuard([Role.ADMIN], async () => {
  const rules = await prisma.pricingRule.findMany({
    orderBy: [{ tier: "asc" }, { vehicleType: "asc" }, { mileBandMin: "asc" }],
  });
  return NextResponse.json({ pricingRules: rules.map(serializePricingRule) });
});

export const POST = withRoleGuard([Role.ADMIN], async (request) => {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const tierRaw = String(body.tier ?? "NEW").toUpperCase();
  const vehicleType = String(body.vehicleType ?? "").trim();
  const mileBandMin = Number(body.mileBandMin);

  if (!vehicleType || !Number.isFinite(mileBandMin)) {
    return NextResponse.json(
      { error: "vehicleType and mileBandMin are required" },
      { status: 400 },
    );
  }
  if (!Object.values(PricingTier).includes(tierRaw as PricingTier)) {
    return NextResponse.json({ error: "Invalid tier" }, { status: 400 });
  }

  const num = (v: unknown, fallback: number) =>
    v == null || v === "" ? fallback : Number(v);

  const rule = await prisma.pricingRule.create({
    data: {
      tier: tierRaw as PricingTier,
      vehicleType,
      mileBandMin,
      mileBandMax:
        body.mileBandMax == null ? null : Number(body.mileBandMax),
      baseRate: body.baseRate == null ? null : num(body.baseRate, 0),
      perMileRate: body.perMileRate == null ? null : num(body.perMileRate, 0),
      londonSurcharge: num(body.londonSurcharge, 0),
      centralLondonSurcharge: num(body.centralLondonSurcharge, 0),
      overnightHoldSurcharge: num(body.overnightHoldSurcharge, 0),
      weekendHoldSurcharge: num(body.weekendHoldSurcharge, 0),
      weekendJobSurcharge: num(body.weekendJobSurcharge, 0),
      multiDropSurcharge: num(body.multiDropSurcharge, 0),
      handballSurcharge: num(body.handballSurcharge, 0),
      cxFallbackMultiplier:
        body.cxFallbackMultiplier == null
          ? null
          : num(body.cxFallbackMultiplier, 0),
    },
  });

  return NextResponse.json(
    { pricingRule: serializePricingRule(rule) },
    { status: 201 },
  );
});
