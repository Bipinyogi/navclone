import { NextResponse } from "next/server";
import { Role, StopType, type JobStatus } from "@prisma/client";
import { withRoleGuard } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { rejectEngineQuoteWrite } from "@/lib/jobs/enforcement";
import { generateDocketRef } from "@/lib/jobs/docket-ref";
import { serializeJob } from "@/lib/jobs/serialize";

export const dynamic = "force-dynamic";

export const GET = withRoleGuard([Role.ADMIN], async () => {
  const jobs = await prisma.job.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      stops: { orderBy: { sequenceOrder: "asc" } },
      invoiceLine: { select: { id: true } },
    },
  });
  return NextResponse.json({ jobs: jobs.map(serializeJob) });
});

export const POST = withRoleGuard([Role.ADMIN], async (request, session) => {
  let body: {
    accountId?: string;
    vehicleType?: string;
    quote?: string | number | null;
    driverCost?: string | number | null;
    status?: string;
    stops?: Array<{ sequenceOrder?: number; type?: string; address?: string }>;
  };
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
  if (!accountId || !vehicleType) {
    return NextResponse.json(
      { error: "accountId and vehicleType are required" },
      { status: 400 },
    );
  }

  const account = await prisma.account.findUnique({ where: { id: accountId } });
  if (!account) {
    return NextResponse.json({ error: "Account not found" }, { status: 404 });
  }

  const docketRef = await generateDocketRef();
  const stops = body.stops ?? [
    { sequenceOrder: 1, type: "COLLECTION", address: "TBD Collection" },
    { sequenceOrder: 2, type: "DELIVERY", address: "TBD Delivery" },
  ];

  const job = await prisma.job.create({
    data: {
      docketRef,
      accountId,
      vehicleType,
      quote: body.quote ?? null,
      driverCost: body.driverCost ?? null,
      status: body.status ? (String(body.status).toUpperCase() as JobStatus) : undefined,
      createdById: session.user.id,
      stops: {
        create: stops.map((s, i) => ({
          sequenceOrder: s.sequenceOrder ?? i + 1,
          type: (String(s.type ?? "COLLECTION").toUpperCase() as StopType),
          address: String(s.address ?? "TBD").trim(),
        })),
      },
    },
    include: {
      stops: { orderBy: { sequenceOrder: "asc" } },
      invoiceLine: { select: { id: true } },
    },
  });

  return NextResponse.json({ job: serializeJob(job) }, { status: 201 });
});
