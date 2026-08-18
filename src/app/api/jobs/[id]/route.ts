import { NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { withRoleGuard } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import {
  applyJobPatchWithLogs,
  pickJobPatch,
  fieldsChanging,
  type JobPatchInput,
} from "@/lib/jobs/edit-log";
import {
  rejectEngineQuoteWrite,
  validateJobEdit,
} from "@/lib/jobs/enforcement";
import { serializeJob } from "@/lib/jobs/serialize";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

async function loadJob(id: string) {
  return prisma.job.findUnique({
    where: { id },
    include: {
      stops: { orderBy: { sequenceOrder: "asc" } },
      invoiceLine: { select: { id: true } },
    },
  });
}

export async function GET(request: Request, context: RouteContext) {
  return withRoleGuard(
    [Role.OPS, Role.ACCOUNTS, Role.ADMIN],
    async () => {
      const { id } = await context.params;
      const job = await loadJob(id);
      if (!job) {
        return NextResponse.json({ error: "Job not found" }, { status: 404 });
      }
      return NextResponse.json({ job: serializeJob(job) });
    },
  )(request);
}

type PatchBody = JobPatchInput & { note?: string };

export async function PATCH(request: Request, context: RouteContext) {
  return withRoleGuard([Role.OPS, Role.ADMIN], async (req, session) => {
    const { id } = await context.params;
    const job = await loadJob(id);
    if (!job) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }

    let body: PatchBody;
    try {
      body = await req.json();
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

    const patch = pickJobPatch(body);
    const changing = fieldsChanging(job, patch);
    const gate = validateJobEdit({
      sessionRole: session.role,
      job: {
        status: job.status,
        hasInvoiceLine: Boolean(job.invoiceLine),
      },
      note: body.note,
      fieldsChanging: changing,
    });
    if (!gate.ok) {
      return NextResponse.json({ error: gate.error }, { status: gate.status });
    }

    await applyJobPatchWithLogs({
      jobId: id,
      editedById: session.user.id,
      before: job,
      patch,
      note: body.note,
    });

    const refreshed = await loadJob(id);
    return NextResponse.json({ job: serializeJob(refreshed!) });
  })(request);
}

export async function DELETE(request: Request, context: RouteContext) {
  return withRoleGuard([Role.OPS, Role.ADMIN], async (_req, session) => {
    const { id } = await context.params;
    const job = await prisma.job.findUnique({
      where: { id },
      include: { invoiceLine: { select: { id: true } } },
    });
    if (!job) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }

    if (job.invoiceLine || job.status === "INVOICED") {
      return NextResponse.json(
        { error: "Invoiced jobs cannot be deleted" },
        { status: 403 },
      );
    }

    await prisma.$transaction([
      prisma.jobEditLog.deleteMany({ where: { jobId: id } }),
      prisma.jobStop.deleteMany({ where: { jobId: id } }),
      prisma.job.delete({ where: { id } }),
    ]);

    return NextResponse.json({ ok: true, deletedBy: session.user.id });
  })(request);
}
