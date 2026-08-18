import { NextResponse } from "next/server";
import { Role, StopType } from "@prisma/client";
import { withRoleGuard } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { rejectEngineQuoteWrite } from "@/lib/jobs/enforcement";
import { generateDocketRef } from "@/lib/jobs/docket-ref";
import { serializeJob } from "@/lib/jobs/serialize";

export const dynamic = "force-dynamic";

export const GET = withRoleGuard(
  [Role.OPS, Role.ACCOUNTS, Role.ADMIN],
  async () => {
    const jobs = await prisma.job.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        stops: { orderBy: { sequenceOrder: "asc" } },
        invoiceLine: { select: { id: true } },
      },
    });
    return NextResponse.json({
      jobs: jobs.map(serializeJob),
    });
  },
);

type CreateBody = {
  accountId?: string;
  vehicleType?: string;
  quote?: string | number | null;
  driverCost?: string | number | null;
  stops?: Array<{
    sequenceOrder?: number;
    type?: string;
    address?: string;
  }>;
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

    const engineGate = rejectEngineQuoteWrite(body);
    if (!engineGate.ok) {
      return NextResponse.json(
        { error: engineGate.error },
        { status: engineGate.status },
      );
    }

    const accountId = String(body.accountId ?? "").trim();
    const vehicleType = String(body.vehicleType ?? "").trim();
    const stops = body.stops ?? [];

    if (!accountId || !vehicleType) {
      return NextResponse.json(
        { error: "accountId and vehicleType are required" },
        { status: 400 },
      );
    }
    if (stops.length < 2) {
      return NextResponse.json(
        { error: "At least two stops (collection + delivery) are required" },
        { status: 400 },
      );
    }

    const account = await prisma.account.findUnique({ where: { id: accountId } });
    if (!account) {
      return NextResponse.json({ error: "Account not found" }, { status: 404 });
    }

    for (const stop of stops) {
      const type = String(stop.type ?? "").toUpperCase();
      if (!Object.values(StopType).includes(type as StopType)) {
        return NextResponse.json(
          { error: "Each stop.type must be COLLECTION or DELIVERY" },
          { status: 400 },
        );
      }
      if (!String(stop.address ?? "").trim()) {
        return NextResponse.json(
          { error: "Each stop requires an address" },
          { status: 400 },
        );
      }
    }

    const docketRef = await generateDocketRef();
    const quote =
      body.quote == null || body.quote === "" ? null : body.quote;
    const driverCost =
      body.driverCost == null || body.driverCost === ""
        ? null
        : body.driverCost;

    const job = await prisma.job.create({
      data: {
        docketRef,
        accountId,
        vehicleType,
        quote,
        driverCost,
        createdById: session.user.id,
        stops: {
          create: stops.map((s, i) => ({
            sequenceOrder: s.sequenceOrder ?? i + 1,
            type: String(s.type).toUpperCase() as StopType,
            address: String(s.address).trim(),
          })),
        },
      },
      include: {
        stops: { orderBy: { sequenceOrder: "asc" } },
        invoiceLine: { select: { id: true } },
      },
    });

    return NextResponse.json({ job: serializeJob(job) }, { status: 201 });
  },
);
