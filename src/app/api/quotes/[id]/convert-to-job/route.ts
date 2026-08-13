import { NextResponse } from "next/server";
import { Role, StopType } from "@prisma/client";
import { withRoleGuard } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { generateDocketRef } from "@/lib/jobs/docket-ref";
import { serializeJob } from "@/lib/jobs/serialize";
import { serializeQuote } from "@/lib/quotes/serialize";
import {
  buildConvertEditLogNotes,
  validateQuoteNotConverted,
} from "@/lib/quotes/validation";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Convert Quote → Job:
 *   quote.engineTotal → job.engineQuote (immutable snapshot)
 *   quote.total → job.quote (including override)
 * Initial JobEditLog rows use existing shape (note encodes override justification).
 */
export async function POST(request: Request, context: RouteContext) {
  return withRoleGuard([Role.OPS, Role.ADMIN], async (_req, session) => {
    const { id } = await context.params;
    const quote = await prisma.quote.findUnique({ where: { id } });
    if (!quote) {
      return NextResponse.json({ error: "Quote not found" }, { status: 404 });
    }

    const convertedGate = validateQuoteNotConverted(quote);
    if (!convertedGate.ok) {
      return NextResponse.json(
        { error: convertedGate.error },
        { status: convertedGate.status },
      );
    }

    const notes = buildConvertEditLogNotes({
      quoteId: quote.id,
      isManualOverride: quote.isManualOverride,
      overrideReason: quote.overrideReason,
    });

    const docketRef = await generateDocketRef();

    const result = await prisma.$transaction(async (tx) => {
      const job = await tx.job.create({
        data: {
          docketRef,
          accountId: quote.accountId,
          vehicleType: quote.vehicleType,
          // Live billed amount from Quote.total (may include override).
          quote: quote.total,
          // Frozen snapshot — do not mutate after set.
          engineQuote: quote.engineTotal,
          createdById: session.user.id,
          stops: {
            create: [
              {
                sequenceOrder: 1,
                type: StopType.COLLECTION,
                address: quote.collectionAddress,
              },
              {
                sequenceOrder: 2,
                type: StopType.DELIVERY,
                address: quote.deliveryAddress,
              },
            ],
          },
        },
        include: {
          stops: { orderBy: { sequenceOrder: "asc" } },
          invoiceLine: { select: { id: true } },
        },
      });

      await tx.jobEditLog.create({
        data: {
          jobId: job.id,
          editedById: session.user.id,
          fieldChanged: "engineQuote",
          oldValue: null,
          newValue: quote.engineTotal.toString(),
          note: notes.engineQuoteNote,
        },
      });

      await tx.jobEditLog.create({
        data: {
          jobId: job.id,
          editedById: session.user.id,
          fieldChanged: "quote",
          oldValue: null,
          newValue: quote.total.toString(),
          note: notes.quoteNote,
        },
      });

      const updatedQuote = await tx.quote.update({
        where: { id: quote.id },
        data: { convertedJobId: job.id },
      });

      return { job, quote: updatedQuote };
    });

    return NextResponse.json(
      {
        job: serializeJob(result.job),
        quote: serializeQuote(result.quote),
      },
      { status: 201 },
    );
  })(request);
}
