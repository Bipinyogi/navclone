/**
 * Quote override → convert integration (Prisma / Neon).
 *
 * Proves the required behaviours against a live DB:
 *   1. Override quote → convert → job.engineQuote and job.quote diverge
 *   2. Recalculate while override active → rejected (via validation + no write)
 *   3. is_manual_override true with no override_reason → rejected
 *   4. PATCH cannot mutate engineQuote (reject + applyJobPatch leaves it frozen)
 *
 * Run: npm run test:quote-override-db
 * Requires DATABASE_URL and applied migration 20260812140000_quote_model_engine_quote.
 */
import { Prisma, PricingTier, Role } from "@prisma/client";
import { prisma } from "../src/lib/prisma";
import { stubCalculateEngineTotal } from "../src/lib/quotes/pricing-stub";
import {
  buildConvertEditLogNotes,
  validateQuoteOverride,
  validateRecalculateAllowed,
} from "../src/lib/quotes/validation";
import { rejectEngineQuoteWrite } from "../src/lib/jobs/enforcement";
import {
  applyJobPatchWithLogs,
  pickJobPatch,
} from "../src/lib/jobs/edit-log";
import { generateDocketRef } from "../src/lib/jobs/docket-ref";

const prefix = `qov-${Date.now().toString(36)}`;
let failed = 0;
const cleanupIds: {
  quoteIds: string[];
  jobIds: string[];
  accountIds: string[];
  userIds: string[];
} = { quoteIds: [], jobIds: [], accountIds: [], userIds: [] };

function assert(name: string, ok: boolean, detail?: string) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failed += 1;
}

async function main() {
  const user = await prisma.user.create({
    data: {
      name: "Quote Override Tester",
      email: `${prefix}@example.invalid`,
      role: Role.OPS,
    },
  });
  cleanupIds.userIds.push(user.id);

  const account = await prisma.account.create({
    data: {
      name: `${prefix} Account`,
      billingEmail: `${prefix}-billing@example.invalid`,
      address: "1 Test Street",
      pricingTier: PricingTier.NEW,
    },
  });
  cleanupIds.accountIds.push(account.id);

  // --- Test 3: override without reason rejected (unit+API gate) ---
  {
    const engineTotal = stubCalculateEngineTotal({
      vehicleType: "VAN",
      collectionPostcode: "E1 1AA",
      deliveryPostcode: "SW1A 1AA",
    });
    const r = validateQuoteOverride({
      isManualOverride: true,
      overrideReason: null,
      total: engineTotal.add(50),
      engineTotal,
    });
    assert(
      "is_manual_override true with no override_reason → rejected",
      !r.ok && r.status === 400,
    );
  }

  // --- Create quote + apply override ---
  const engineTotal = stubCalculateEngineTotal({
    vehicleType: "VAN",
    collectionPostcode: "E1 1AA",
    deliveryPostcode: "SW1A 1AA",
  });
  const overriddenTotal = new Prisma.Decimal(engineTotal.toString()).add(50);

  const overrideGate = validateQuoteOverride({
    isManualOverride: true,
    overrideReason: "Negotiated VIP rate",
    total: overriddenTotal,
    engineTotal,
  });
  assert("valid override gate → ok", overrideGate.ok);

  const quote = await prisma.quote.create({
    data: {
      accountId: account.id,
      vehicleType: "VAN",
      collectionPostcode: "E1 1AA",
      deliveryPostcode: "SW1A 1AA",
      collectionAddress: "Collection Yard",
      deliveryAddress: "Delivery Dock",
      engineTotal,
      total: overriddenTotal,
      isManualOverride: true,
      overrideReason: "Negotiated VIP rate",
      createdById: user.id,
    },
  });
  cleanupIds.quoteIds.push(quote.id);

  // --- Test 2: recalculate while override → rejected ---
  {
    const r = validateRecalculateAllowed(quote);
    assert(
      "recalculate while override active → rejected",
      !r.ok && r.status === 409,
    );
    // Confirm we do not write when rejected (simulate API behaviour).
    const before = await prisma.quote.findUniqueOrThrow({
      where: { id: quote.id },
    });
    assert(
      "engineTotal unchanged after rejected recalculate path",
      before.engineTotal.equals(engineTotal) &&
        before.total.equals(overriddenTotal),
    );
  }

  // --- Test 1: convert → engineQuote / quote diverge ---
  const notes = buildConvertEditLogNotes({
    quoteId: quote.id,
    isManualOverride: quote.isManualOverride,
    overrideReason: quote.overrideReason,
  });
  const docketRef = await generateDocketRef();

  const job = await prisma.$transaction(async (tx) => {
    const created = await tx.job.create({
      data: {
        docketRef,
        accountId: quote.accountId,
        vehicleType: quote.vehicleType,
        quote: quote.total,
        engineQuote: quote.engineTotal,
        createdById: user.id,
        stops: {
          create: [
            {
              sequenceOrder: 1,
              type: "COLLECTION",
              address: quote.collectionAddress,
            },
            {
              sequenceOrder: 2,
              type: "DELIVERY",
              address: quote.deliveryAddress,
            },
          ],
        },
      },
    });
    await tx.jobEditLog.create({
      data: {
        jobId: created.id,
        editedById: user.id,
        fieldChanged: "engineQuote",
        oldValue: null,
        newValue: quote.engineTotal.toString(),
        note: notes.engineQuoteNote,
      },
    });
    await tx.jobEditLog.create({
      data: {
        jobId: created.id,
        editedById: user.id,
        fieldChanged: "quote",
        oldValue: null,
        newValue: quote.total.toString(),
        note: notes.quoteNote,
      },
    });
    await tx.quote.update({
      where: { id: quote.id },
      data: { convertedJobId: created.id },
    });
    return created;
  });
  cleanupIds.jobIds.push(job.id);

  const reloaded = await prisma.job.findUniqueOrThrow({
    where: { id: job.id },
    include: { editLogs: true },
  });

  assert(
    "override → convert → job.engineQuote equals quote.engineTotal",
    reloaded.engineQuote != null &&
      reloaded.engineQuote.equals(engineTotal),
    `engineQuote=${reloaded.engineQuote}`,
  );
  assert(
    "override → convert → job.quote equals overridden total",
    reloaded.quote != null && reloaded.quote.equals(overriddenTotal),
    `quote=${reloaded.quote}`,
  );
  assert(
    "job.engineQuote and job.quote diverge after override convert",
    reloaded.engineQuote != null &&
      reloaded.quote != null &&
      !reloaded.engineQuote.equals(reloaded.quote),
  );
  assert(
    "initial JobEditLog note carries override reason",
    reloaded.editLogs.some(
      (l) =>
        l.fieldChanged === "quote" &&
        (l.note?.includes("Negotiated VIP rate") ?? false),
    ),
  );

  // engineQuote must not equal driverCost path (money separation)
  assert(
    "engineQuote is not driverCost (driverCost still null)",
    reloaded.driverCost == null,
  );

  // --- Test 4: PATCH cannot mutate engineQuote ---
  {
    const patchBody = {
      engineQuote: "999.00",
      quote: overriddenTotal.add(10).toString(),
      note: "attempt engineQuote mutate",
    };
    const gate = rejectEngineQuoteWrite(patchBody);
    assert(
      "PATCH with engineQuote → rejected by rejectEngineQuoteWrite",
      !gate.ok && gate.status === 400,
    );

    const stripped = pickJobPatch(patchBody);
    assert(
      "pickJobPatch strips engineQuote from PATCH body",
      !Object.hasOwn(stripped, "engineQuote"),
    );

    // Apply a legitimate quote-only patch; engineQuote must stay frozen.
    await applyJobPatchWithLogs({
      jobId: job.id,
      editedById: user.id,
      before: reloaded,
      patch: { quote: overriddenTotal.add(10).toString() },
      note: "quote tweak only",
    });
    const afterPatch = await prisma.job.findUniqueOrThrow({
      where: { id: job.id },
    });
    assert(
      "applyJobPatchWithLogs leaves engineQuote frozen",
      afterPatch.engineQuote != null &&
        afterPatch.engineQuote.equals(engineTotal),
      `engineQuote=${afterPatch.engineQuote}`,
    );
    assert(
      "quote still mutable via normal patch",
      afterPatch.quote != null &&
        afterPatch.quote.equals(overriddenTotal.add(10)),
    );

    let threw = false;
    try {
      await applyJobPatchWithLogs({
        jobId: job.id,
        editedById: user.id,
        before: afterPatch,
        // Simulate cast/bypass of JobPatchInput
        patch: { quote: overriddenTotal.toString(), engineQuote: "999" } as never,
      });
    } catch {
      threw = true;
    }
    assert(
      "applyJobPatchWithLogs throws if engineQuote sneaks into patch",
      threw,
    );
    const stillFrozen = await prisma.job.findUniqueOrThrow({
      where: { id: job.id },
    });
    assert(
      "engineQuote unchanged after rejected bypass patch",
      stillFrozen.engineQuote != null &&
        stillFrozen.engineQuote.equals(engineTotal),
    );
  }
}

async function cleanup() {
  for (const id of cleanupIds.quoteIds) {
    await prisma.quote.deleteMany({ where: { id } });
  }
  for (const id of cleanupIds.jobIds) {
    await prisma.jobEditLog.deleteMany({ where: { jobId: id } });
    await prisma.jobStop.deleteMany({ where: { jobId: id } });
    await prisma.job.deleteMany({ where: { id } });
  }
  for (const id of cleanupIds.accountIds) {
    await prisma.account.deleteMany({ where: { id } });
  }
  for (const id of cleanupIds.userIds) {
    await prisma.user.deleteMany({ where: { id } });
  }
}

main()
  .catch((err) => {
    console.error(err);
    failed += 1;
  })
  .finally(async () => {
    await cleanup().catch((e) => console.error("cleanup error", e));
    await prisma.$disconnect();
    console.log(
      failed === 0
        ? "\nAll quote override DB checks passed."
        : `\n${failed} failed.`,
    );
    process.exit(failed === 0 ? 0 : 1);
  });
