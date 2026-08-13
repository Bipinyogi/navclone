import { Prisma } from "@prisma/client";

export type QuoteValidation =
  | { ok: true }
  | { ok: false; status: number; error: string };

/**
 * Quote.engineTotal is written only by create stub + recalculate (when override off).
 * Reject any client body that attempts to set it directly (fail-closed, mirrors
 * rejectEngineQuoteWrite for Job.engineQuote).
 */
export function rejectEngineTotalWrite(
  body: object | null | undefined,
): QuoteValidation {
  if (body != null && Object.hasOwn(body, "engineTotal")) {
    return {
      ok: false,
      status: 400,
      error:
        "engineTotal is immutable via request body — use recalculate (or create stub)",
    };
  }
  return { ok: true };
}

function toDecimal(value: string | number | Prisma.Decimal): Prisma.Decimal {
  if (value instanceof Prisma.Decimal) return value;
  return new Prisma.Decimal(value);
}

function decimalsEqual(a: Prisma.Decimal, b: Prisma.Decimal): boolean {
  return a.equals(b);
}

/**
 * Server-side Quote override rules (API layer — not a DB CHECK).
 *
 * Invariant: total may differ from engineTotal only when isManualOverride
 * is true AND overrideReason is non-empty.
 */
export function validateQuoteOverride(params: {
  isManualOverride: boolean;
  overrideReason?: string | null;
  total: string | number | Prisma.Decimal;
  engineTotal: string | number | Prisma.Decimal;
}): QuoteValidation {
  const total = toDecimal(params.total);
  const engineTotal = toDecimal(params.engineTotal);
  const reason = (params.overrideReason ?? "").trim();

  if (params.isManualOverride) {
    if (!reason) {
      return {
        ok: false,
        status: 400,
        error:
          "overrideReason is required when isManualOverride is true",
      };
    }
    if (decimalsEqual(total, engineTotal)) {
      return {
        ok: false,
        status: 400,
        error:
          "Manual override requires total to differ from engineTotal",
      };
    }
    return { ok: true };
  }

  // Toggle off / no override: total must match engine; reason must be clear.
  if (!decimalsEqual(total, engineTotal)) {
    return {
      ok: false,
      status: 400,
      error:
        "total cannot differ from engineTotal unless isManualOverride is true with a reason",
    };
  }

  return { ok: true };
}

/** Recalculate is rejected while a manual override is active (fail-safe). */
export function validateRecalculateAllowed(quote: {
  isManualOverride: boolean;
}): QuoteValidation {
  if (quote.isManualOverride) {
    return {
      ok: false,
      status: 409,
      error:
        "Cannot recalculate while isManualOverride is true — clear the override first",
    };
  }
  return { ok: true };
}

export function validateQuoteNotConverted(quote: {
  convertedJobId: string | null;
}): QuoteValidation {
  if (quote.convertedJobId) {
    return {
      ok: false,
      status: 409,
      error: "Quote already converted to a job",
    };
  }
  return { ok: true };
}

/**
 * JobEditLog encoding for convert-to-job (existing shape only — no new columns).
 *
 * Conflict assessment: JobEditLog has fieldChanged / oldValue / newValue / note —
 * no dedicated isManualOverride or overrideReason columns. We do NOT invent columns.
 *
 * Encoding:
 *   1. fieldChanged="engineQuote", newValue=engineTotal string,
 *      note="Converted from quote {id}"
 *   2. fieldChanged="quote", newValue=total string,
 *      note= if override:
 *        "Converted from quote {id}; isManualOverride=true; overrideReason: {reason}"
 *      else:
 *        "Converted from quote {id}"
 */
export function buildConvertEditLogNotes(params: {
  quoteId: string;
  isManualOverride: boolean;
  overrideReason: string | null;
}): { engineQuoteNote: string; quoteNote: string } {
  const base = `Converted from quote ${params.quoteId}`;
  if (params.isManualOverride) {
    const reason = (params.overrideReason ?? "").trim() || "(missing)";
    return {
      engineQuoteNote: base,
      quoteNote: `${base}; isManualOverride=true; overrideReason: ${reason}`,
    };
  }
  return { engineQuoteNote: base, quoteNote: base };
}
