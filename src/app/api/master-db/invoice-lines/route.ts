import { NextResponse } from "next/server";
import { JobStatus, Role } from "@prisma/client";
import { withRoleGuard } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { validateInvoiceLineCreate } from "@/lib/jobs/enforcement";

export const dynamic = "force-dynamic";

/**
 * Creates InvoiceLine + sets job INVOICED — permanently locks job for non-Admin.
 * Phase 5 will wrap this in InvoiceRun; Phase 1 uses Master DB for evidence.
 */
export const POST = withRoleGuard([Role.ADMIN], async (request) => {
  let body: { jobId?: string; invoiceId?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const jobId = String(body.jobId ?? "").trim();
  if (!jobId) {
    return NextResponse.json({ error: "jobId is required" }, { status: 400 });
  }

  const job = await prisma.job.findUnique({
    where: { id: jobId },
    include: { invoiceLine: true, account: true },
  });
  if (!job) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }

  const gate = validateInvoiceLineCreate({
    quote: job.quote,
    status: job.status,
    hasInvoiceLine: Boolean(job.invoiceLine),
  });
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status });
  }

  let invoiceId = body.invoiceId?.trim();
  if (!invoiceId) {
    const run = await prisma.invoiceRun.create({
      data: { runDate: new Date() },
    });
    const vatRate = Number(job.account.vatTreatment) / 100;
    const amount = job.quote!;
    const vatAmount = amount.mul(vatRate);
    const invoice = await prisma.invoice.create({
      data: {
        invoiceRunId: run.id,
        accountId: job.accountId,
        vatAmount,
        totalAmount: amount.add(vatAmount),
      },
    });
    invoiceId = invoice.id;
  }

  const line = await prisma.$transaction(async (tx) => {
    const created = await tx.invoiceLine.create({
      data: {
        invoiceId: invoiceId!,
        jobId,
        amount: job.quote!,
      },
    });
    await tx.job.update({
      where: { id: jobId },
      data: { status: JobStatus.INVOICED },
    });
    return created;
  });

  return NextResponse.json(
    {
      invoiceLine: {
        id: line.id,
        invoiceId: line.invoiceId,
        jobId: line.jobId,
        amount: line.amount.toString(),
      },
      locked: true,
    },
    { status: 201 },
  );
});
