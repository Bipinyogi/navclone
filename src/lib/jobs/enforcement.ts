import { JobStatus, Role } from "@prisma/client";

const DELIVERED_OR_LATER: readonly JobStatus[] = [
  JobStatus.DELIVERED,
  JobStatus.INVOICED,
];

export type JobLockContext = {
  status: JobStatus;
  hasInvoiceLine: boolean;
};

export function isDeliveredOrLater(status: JobStatus): boolean {
  return DELIVERED_OR_LATER.includes(status);
}

/** Invoiced lock: status INVOICED or an InvoiceLine row exists. */
export function isInvoicedLocked(job: JobLockContext): boolean {
  return job.status === JobStatus.INVOICED || job.hasInvoiceLine;
}

export type EditValidation =
  | { ok: true }
  | { ok: false; status: number; error: string };

/**
 * Job.engineQuote is a frozen snapshot of Quote.engineTotal at convert-to-job.
 * Convert-to-job is the only writer — reject any create/PATCH that includes it.
 */
export function rejectEngineQuoteWrite(
  body: object | null | undefined,
): EditValidation {
  if (body != null && Object.hasOwn(body, "engineQuote")) {
    return {
      ok: false,
      status: 400,
      error:
        "engineQuote is immutable and can only be set via quote convert-to-job",
    };
  }
  return { ok: true };
}

/**
 * Server-side edit gate for job PATCH / Master DB job updates.
 * Admin does NOT bypass mandatory note when status >= DELIVERED.
 */
export function validateJobEdit(params: {
  sessionRole: Role;
  job: JobLockContext;
  note: string | undefined;
  fieldsChanging: readonly string[];
}): EditValidation {
  const { sessionRole, job, note, fieldsChanging } = params;

  if (fieldsChanging.length === 0) {
    return { ok: false, status: 400, error: "No fields to update" };
  }

  const locked = isInvoicedLocked(job);

  if (locked && sessionRole !== Role.ADMIN) {
    return {
      ok: false,
      status: 403,
      error: "Job is invoiced and locked for non-Admin edits",
    };
  }

  if (
    locked &&
    sessionRole === Role.OPS &&
    fieldsChanging.some((f) => f === "quote")
  ) {
    return {
      ok: false,
      status: 403,
      error: "Ops cannot edit quote on invoiced jobs",
    };
  }

  if (isDeliveredOrLater(job.status)) {
    const trimmed = (note ?? "").trim();
    if (!trimmed) {
      return {
        ok: false,
        status: 400,
        error:
          "A non-empty note is required when editing jobs at Delivered status or later",
      };
    }
  }

  return { ok: true };
}

export function validateInvoiceLineCreate(job: {
  quote: { toString(): string } | null;
  status: JobStatus;
  hasInvoiceLine: boolean;
}): EditValidation {
  if (job.hasInvoiceLine) {
    return { ok: false, status: 409, error: "Job already has an InvoiceLine" };
  }
  if (job.quote == null) {
    return {
      ok: false,
      status: 400,
      error: "Cannot invoice a job without a quote",
    };
  }
  if (job.status !== JobStatus.DELIVERED) {
    return {
      ok: false,
      status: 400,
      error: "Job must be DELIVERED before creating an InvoiceLine",
    };
  }
  return { ok: true };
}
