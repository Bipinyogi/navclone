import { NextResponse } from "next/server";
import { Role, StopStatus, StopType } from "@prisma/client";
import { withRoleGuard } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import {
  applyJobStopPatchWithLogs,
  pickJobStopPatch,
  type JobStopPatchInput,
} from "@/lib/jobs/edit-log";
import { validateJobEdit } from "@/lib/jobs/enforcement";
import { serializeStop } from "@/lib/jobs/serialize";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  return withRoleGuard([Role.ADMIN], async () => {
    const { id } = await context.params;
    const stop = await prisma.jobStop.findUnique({ where: { id } });
    if (!stop) {
      return NextResponse.json({ error: "Stop not found" }, { status: 404 });
    }
    return NextResponse.json({ stop: serializeStop(stop) });
  })(request);
}

type PatchBody = JobStopPatchInput & { note?: string };

export async function PATCH(request: Request, context: RouteContext) {
  return withRoleGuard([Role.ADMIN], async (req, session) => {
    const { id } = await context.params;
    const stop = await prisma.jobStop.findUnique({ where: { id } });
    if (!stop) {
      return NextResponse.json({ error: "Stop not found" }, { status: 404 });
    }

    const job = await prisma.job.findUnique({
      where: { id: stop.jobId },
      include: { invoiceLine: { select: { id: true } } },
    });
    if (!job) {
      return NextResponse.json({ error: "Parent job not found" }, { status: 404 });
    }

    let body: PatchBody;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const patch = pickJobStopPatch(body);
    if (patch.type !== undefined) {
      const t = String(patch.type).toUpperCase();
      if (!Object.values(StopType).includes(t as StopType)) {
        return NextResponse.json({ error: "Invalid stop type" }, { status: 400 });
      }
      patch.type = t as StopType;
    }
    if (patch.status !== undefined) {
      const s = String(patch.status).toUpperCase();
      if (!Object.values(StopStatus).includes(s as StopStatus)) {
        return NextResponse.json({ error: "Invalid stop status" }, { status: 400 });
      }
      patch.status = s as StopStatus;
    }

    const gate = validateJobEdit({
      sessionRole: session.role,
      job: {
        status: job.status,
        hasInvoiceLine: Boolean(job.invoiceLine),
      },
      note: body.note,
      fieldsChanging: Object.keys(patch).map((f) => `stop.${f}`),
    });
    if (!gate.ok) {
      return NextResponse.json({ error: gate.error }, { status: gate.status });
    }

    const updated = await applyJobStopPatchWithLogs({
      stop,
      editedById: session.user.id,
      patch,
      note: body.note,
    });

    return NextResponse.json({ stop: serializeStop(updated) });
  })(request);
}

export async function DELETE(request: Request, context: RouteContext) {
  return withRoleGuard([Role.ADMIN], async () => {
    const { id } = await context.params;
    await prisma.jobStop.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  })(request);
}
