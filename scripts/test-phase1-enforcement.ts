/**
 * Phase 1 enforcement unit tests (no live HTTP / Neon).
 * Run: npm run test:phase1-enforcement
 */
import { JobStatus, Role } from "@prisma/client";
import {
  isDeliveredOrLater,
  isInvoicedLocked,
  validateInvoiceLineCreate,
  validateJobEdit,
} from "../src/lib/jobs/enforcement";

let failed = 0;

function assert(name: string, ok: boolean, detail?: string) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failed += 1;
}

assert("DELIVERED is delivered-or-later", isDeliveredOrLater(JobStatus.DELIVERED));
assert("INVOICED is delivered-or-later", isDeliveredOrLater(JobStatus.INVOICED));
assert("BOOKED is not delivered-or-later", !isDeliveredOrLater(JobStatus.BOOKED));

assert(
  "InvoiceLine row locks job",
  isInvoicedLocked({ status: JobStatus.DELIVERED, hasInvoiceLine: true }),
);
assert(
  "INVOICED status locks job",
  isInvoicedLocked({ status: JobStatus.INVOICED, hasInvoiceLine: false }),
);

{
  const r = validateJobEdit({
    sessionRole: Role.OPS,
    job: { status: JobStatus.DELIVERED, hasInvoiceLine: false },
    note: "",
    fieldsChanging: ["vehicleType"],
  });
  assert("Ops Delivered edit without note → rejected", !r.ok && r.status === 400);
}

{
  const r = validateJobEdit({
    sessionRole: Role.ADMIN,
    job: { status: JobStatus.DELIVERED, hasInvoiceLine: false },
    note: "  ",
    fieldsChanging: ["quote"],
  });
  assert("Admin Delivered edit without note → rejected", !r.ok && r.status === 400);
}

{
  const r = validateJobEdit({
    sessionRole: Role.ADMIN,
    job: { status: JobStatus.DELIVERED, hasInvoiceLine: false },
    note: "Customer called back",
    fieldsChanging: ["quote"],
  });
  assert("Admin Delivered edit with note → ok", r.ok);
}

{
  const r = validateJobEdit({
    sessionRole: Role.OPS,
    job: { status: JobStatus.INVOICED, hasInvoiceLine: true },
    note: "Should not matter",
    fieldsChanging: ["vehicleType"],
  });
  assert("Ops invoiced job edit → 403", !r.ok && r.status === 403);
}

{
  const r = validateJobEdit({
    sessionRole: Role.OPS,
    job: { status: JobStatus.INVOICED, hasInvoiceLine: true },
    note: "Price tweak",
    fieldsChanging: ["quote"],
  });
  assert("Ops invoiced quote edit → 403", !r.ok && r.status === 403);
}

{
  const r = validateJobEdit({
    sessionRole: Role.ADMIN,
    job: { status: JobStatus.INVOICED, hasInvoiceLine: true },
    note: "Admin correction",
    fieldsChanging: ["quote"],
  });
  assert("Admin invoiced quote edit with note → ok", r.ok);
}

{
  const r = validateInvoiceLineCreate({
    quote: null,
    status: JobStatus.DELIVERED,
    hasInvoiceLine: false,
  });
  assert("InvoiceLine without quote → rejected", !r.ok);
}

{
  const r = validateInvoiceLineCreate({
    quote: { toString: () => "100" },
    status: JobStatus.DELIVERED,
    hasInvoiceLine: false,
  });
  assert("InvoiceLine on DELIVERED with quote → ok", r.ok);
}

console.log(
  failed === 0
    ? "\nAll phase1 enforcement unit checks passed."
    : `\n${failed} failed.`,
);
process.exit(failed === 0 ? 0 : 1);
