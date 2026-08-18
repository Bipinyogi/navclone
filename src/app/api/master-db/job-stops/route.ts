import { NextResponse } from "next/server";
import { Role, StopType } from "@prisma/client";
import { withRoleGuard } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { serializeStop } from "@/lib/jobs/serialize";

export const dynamic = "force-dynamic";

export const GET = withRoleGuard([Role.ADMIN], async (request) => {
  const url = new URL(request.url);
  const jobId = url.searchParams.get("jobId");
  const stops = await prisma.jobStop.findMany({
    where: jobId ? { jobId } : undefined,
    orderBy: [{ jobId: "asc" }, { sequenceOrder: "asc" }],
  });
  return NextResponse.json({ stops: stops.map(serializeStop) });
});

export const POST = withRoleGuard([Role.ADMIN], async (request) => {
  let body: {
    jobId?: string;
    sequenceOrder?: number;
    type?: string;
    address?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const jobId = String(body.jobId ?? "").trim();
  const address = String(body.address ?? "").trim();
  const typeRaw = String(body.type ?? "COLLECTION").toUpperCase();

  if (!jobId || !address) {
    return NextResponse.json(
      { error: "jobId and address are required" },
      { status: 400 },
    );
  }
  if (!Object.values(StopType).includes(typeRaw as StopType)) {
    return NextResponse.json({ error: "Invalid stop type" }, { status: 400 });
  }

  const job = await prisma.job.findUnique({ where: { id: jobId } });
  if (!job) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }

  const stop = await prisma.jobStop.create({
    data: {
      jobId,
      sequenceOrder: body.sequenceOrder ?? 1,
      type: typeRaw as StopType,
      address,
    },
  });

  return NextResponse.json({ stop: serializeStop(stop) }, { status: 201 });
});
