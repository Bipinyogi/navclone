/**
 * Quote override rules — unit tests (no DB / HTTP).
 * Covers invariant + recalculate reject + missing reason + engineQuote immutability.
 *
 * Run: npm run test:quote-override
 */
import { Prisma } from "@prisma/client";
import { rejectEngineQuoteWrite } from "../src/lib/jobs/enforcement";
import { pickJobPatch } from "../src/lib/jobs/edit-log";
import {
  buildConvertEditLogNotes,
  rejectEngineTotalWrite,
  validateQuoteOverride,
  validateRecalculateAllowed,
} from "../src/lib/quotes/validation";

let failed = 0;

function assert(name: string, ok: boolean, detail?: string) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failed += 1;
}

{
  const r = validateQuoteOverride({
    isManualOverride: true,
    overrideReason: "",
    total: "150.00",
    engineTotal: "100.00",
  });
  assert(
    "is_manual_override true with no override_reason → rejected",
    !r.ok && r.status === 400,
  );
}

{
  const r = validateQuoteOverride({
    isManualOverride: true,
    overrideReason: "   ",
    total: "150.00",
    engineTotal: "100.00",
  });
  assert("whitespace-only override_reason → rejected", !r.ok);
}

{
  const r = validateQuoteOverride({
    isManualOverride: true,
    overrideReason: "Customer negotiated",
    total: "100.00",
    engineTotal: "100.00",
  });
  assert(
    "override with total === engineTotal → rejected",
    !r.ok && r.status === 400,
  );
}

{
  const r = validateQuoteOverride({
    isManualOverride: true,
    overrideReason: "Customer negotiated",
    total: "150.00",
    engineTotal: "100.00",
  });
  assert("valid override → ok", r.ok);
}

{
  const r = validateQuoteOverride({
    isManualOverride: false,
    overrideReason: null,
    total: "150.00",
    engineTotal: "100.00",
  });
  assert(
    "total differs without override toggle → rejected",
    !r.ok,
  );
}

{
  const r = validateQuoteOverride({
    isManualOverride: false,
    overrideReason: null,
    total: new Prisma.Decimal("103.00"),
    engineTotal: new Prisma.Decimal("103.00"),
  });
  assert("aligned totals without override → ok", r.ok);
}

{
  const r = validateRecalculateAllowed({ isManualOverride: true });
  assert(
    "recalculate while override active → rejected",
    !r.ok && r.status === 409,
  );
}

{
  const r = validateRecalculateAllowed({ isManualOverride: false });
  assert("recalculate without override → ok", r.ok);
}

{
  const notes = buildConvertEditLogNotes({
    quoteId: "q_test",
    isManualOverride: true,
    overrideReason: "VIP rate",
  });
  assert(
    "convert notes encode override in JobEditLog.note",
    notes.quoteNote.includes("isManualOverride=true") &&
      notes.quoteNote.includes("VIP rate"),
  );
}

{
  const r = rejectEngineQuoteWrite({ engineQuote: "999.00", quote: "100" });
  assert(
    "PATCH body with engineQuote → rejected",
    !r.ok && r.status === 400,
  );
}

{
  const r = rejectEngineTotalWrite({ engineTotal: 999, total: "100" });
  assert(
    "PATCH body with engineTotal → rejected",
    !r.ok && r.status === 400,
  );
}

{
  const r = rejectEngineTotalWrite({ total: "100", isManualOverride: true });
  assert("PATCH body without engineTotal → ok", r.ok);
}

{
  const r = rejectEngineQuoteWrite({ quote: "100", note: "ok" });
  assert("PATCH body without engineQuote → ok", r.ok);
}

{
  const r = rejectEngineQuoteWrite({
    accountId: "a1",
    vehicleType: "VAN",
    engineQuote: "50",
  });
  assert("direct create body with engineQuote → rejected", !r.ok);
}

{
  const patch = pickJobPatch({
    quote: "200",
    // @ts-expect-error engineQuote must not be a patchable field
    engineQuote: "999",
  });
  assert(
    "pickJobPatch omits engineQuote (TRACKED_FIELDS)",
    !Object.hasOwn(patch, "engineQuote") && patch.quote === "200",
  );
}

console.log(
  failed === 0
    ? "\nAll quote override unit checks passed."
    : `\n${failed} failed.`,
);
process.exit(failed === 0 ? 0 : 1);
