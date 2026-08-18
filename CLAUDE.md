# Same Day Courier — Internal Operations System
## Engineering Spec for Claude Code (Build Reference)

This document is the build reference for an internally-owned replacement for Courier Navigator, developed for Same Day Courier Ltd. It reflects PRD v2 (agreed with the business owner) and is broken into phases — **build strictly in phase order, do not jump ahead to later-phase features even if they seem easy to bolt on early.**

**Target timeline:** Week 10 = first working demo, tested internally for a week before further scope is added. Confirmed realistic by the business owner — do not silently expand scope beyond what's in a given phase without it being explicitly requested.

---

## 0. Tech Stack (match existing project conventions)

- Next.js (App Router), TypeScript, React
- Tailwind CSS
- Prisma ORM + Neon Postgres
- Deployed on Vercel
- Resend for transactional email (Phase 4 only — do not build email sending before Phase 4 is reached, see Section 6)
- Reuse existing `recommendVehicle()` engine and Google Distance Matrix integration already built for the public-facing site — do not reimplement these from scratch, import/adapt them.

---

## 1. Ground Rules (read before writing any code)

1. **Enforce every business rule server-side, never only in the UI.** Several rules below (mandatory edit notes, Quote locking) are safety-critical and must reject invalid requests at the API/database layer even if the frontend is somehow bypassed.
2. **Do not guess at unresolved business logic.** Section 8 lists open questions that have no confirmed answer yet. Where a feature depends on one of these, stub it clearly (e.g., a TODO with the open question referenced) rather than inventing a plausible-sounding default — several past assumptions in this project turned out wrong and caused rework.
3. **Money fields are never ambiguous.** `quote` (customer-billed amount) and `driver_cost` (internal cost) are structurally separate fields on `Job`, never conflated, never derived from each other. This was a repeated real source of error in the legacy system this is replacing — do not repeat it.
4. **Every job records who created and who edited it.** No anonymous or unattributed changes to job data, ever.

---

## 2. Roles & Permissions

Three roles: `OPS`, `ACCOUNTS`, `ADMIN`. Enforce via middleware/route guards on every relevant API route, not just conditional UI rendering.

| Capability | Ops | Accounts | Admin |
|---|---|---|---|
| View all jobs | ✅ | ✅ (read-only) | ✅ |
| Create job / add stops | ✅ | ❌ | ✅ |
| Edit job before status = Delivered | ✅ | ❌ | ✅ |
| Edit job after Delivered | ✅ **only with a non-empty `note`** | ❌ | ✅ |
| Edit job after status = Invoiced | ❌ (locked) | ❌ | ✅ |
| View quote/pricing fields | ✅ | ✅ | ✅ |
| Edit `quote` | ✅ until Invoiced | ❌ | ✅ |
| Mark jobs Invoiced (as part of an InvoiceRun) | ❌ | ✅ only if all included jobs have status = Delivered | ✅ |
| Master DB (raw CRUD on all tables) | ❌ | ❌ | ✅ |
| User management | ❌ | ❌ | ✅ |

---

## 3. Data Model (Prisma schema — Phase 1 target)

```prisma
enum Role {
  OPS
  ACCOUNTS
  ADMIN
}

enum PricingTier {
  OLD
  NEW
  HIGHER_LIABILITY
}

enum JobStatus {
  BOOKED
  QUOTE_APPROVED
  DRIVER_ASSIGNED
  IN_TRANSIT
  DELIVERED
  INVOICED
}

enum StopType {
  COLLECTION
  DELIVERY
}

enum StopStatus {
  PENDING
  COMPLETE
}

model User {
  id        String   @id @default(cuid())
  name      String
  email     String   @unique
  role      Role
  createdAt DateTime @default(now())
}

model Account {
  id            String      @id @default(cuid())
  name          String
  billingEmail  String
  address       String
  pricingTier   PricingTier
  vatTreatment  Decimal     @default(20.0) // percent
  bookingNotes  String?     // shown as a prompt to Ops at booking time, never sent to customer
  jobs          Job[]
  createdAt     DateTime    @default(now())
}

model Driver {
  id             String @id @default(cuid())
  name           String
  contact        String
  vehicleAssigned String?
  jobs           Job[]
}

model Job {
  id           String     @id @default(cuid())
  docketRef    String     @unique // auto-generated, e.g. SDC-YYYYMMDD-XXXX pattern (reuse existing generator if present)
  accountId    String
  account      Account    @relation(fields: [accountId], references: [id])
  vehicleType  String
  quote        Decimal?   // customer-billed amount. System-calculated by default in Phase 2, Ops-editable until Invoiced. NEVER derived from driverCost.
  driverCost   Decimal?   // internal cost, entered manually once driver sourced (Phase 3). Structurally separate from quote.
  status       JobStatus  @default(BOOKED)
  driverId     String?
  driver       Driver?    @relation(fields: [driverId], references: [id])
  eta          DateTime?
  createdById  String
  createdBy    User       @relation("JobCreatedBy", fields: [createdById], references: [id])
  stops        JobStop[]
  editLogs     JobEditLog[]
  invoiceLine  InvoiceLine?
  createdAt    DateTime   @default(now())
}

model JobStop {
  id            String     @id @default(cuid())
  jobId         String
  job           Job        @relation(fields: [jobId], references: [id])
  sequenceOrder Int        // as entered by Ops — DO NOT auto-reorder for routing. See Section 8, confirmed decision.
  type          StopType
  address       String
  status        StopStatus @default(PENDING)
  podSigneeName String?
  podTimestamp  DateTime?
}

model JobEditLog {
  id           String   @id @default(cuid())
  jobId        String
  job          Job      @relation(fields: [jobId], references: [id])
  editedById   String
  editedBy     User     @relation(fields: [editedById], references: [id])
  fieldChanged String
  oldValue     String?
  newValue     String?
  note         String?  // REQUIRED (enforce at API layer) if job.status was >= DELIVERED at time of edit
  createdAt    DateTime @default(now())
}

model PricingRule {
  // Phase 2 — populate from the confirmed rate tables (Old/New/Higher Liability x vehicle type x mileage bands)
  id                     String      @id @default(cuid())
  tier                   PricingTier
  vehicleType            String
  mileBandMin            Int
  mileBandMax            Int?        // null = open-ended band (e.g. "101+")
  baseRate               Decimal?    // flat rate for banded rows
  perMileRate            Decimal?    // for open-ended bands priced per mile
  londonSurcharge        Decimal
  centralLondonSurcharge Decimal
  overnightHoldSurcharge Decimal
  weekendHoldSurcharge   Decimal
  weekendJobSurcharge    Decimal
  multiDropSurcharge     Decimal     // flat, applied once per job if stop count > 2 — confirmed, not per-stop
  handballSurcharge      Decimal
  cxFallbackMultiplier   Decimal?    // 1.3 (Old), 1.25 (New). HIGHER_LIABILITY VALUE UNCONFIRMED — see Section 8, do not hardcode a guess.
}

model InvoiceRun {
  id        String    @id @default(cuid())
  runDate   DateTime  // Monday or Thursday
  invoices  Invoice[]
  createdAt DateTime  @default(now())
}

model Invoice {
  id            String        @id @default(cuid())
  invoiceRunId  String
  invoiceRun    InvoiceRun    @relation(fields: [invoiceRunId], references: [id])
  accountId     String
  account       Account       @relation(fields: [accountId], references: [id])
  lines         InvoiceLine[]
  vatAmount     Decimal
  totalAmount   Decimal
  createdAt     DateTime      @default(now())
}

model InvoiceLine {
  id        String  @id @default(cuid())
  invoiceId String
  invoice   Invoice @relation(fields: [invoiceId], references: [id])
  jobId     String  @unique
  job       Job     @relation(fields: [jobId], references: [id])
  amount    Decimal // = job.quote at time of invoicing, frozen — job locks on creation of this row
}
```

---

## 4. Build Phases

### Phase 1 — Foundation (build first)
- [ ] Prisma schema above, migrations, Neon Postgres connection
- [ ] Auth (role-based, server-enforced per Section 2 table)
- [ ] Job creation: select Account, add ordered `JobStop`s, select vehicle type
- [ ] **Quote is a manual input field in this phase** — placeholder only, real calculation comes in Phase 2. Label it clearly as manual-entry in the UI so nobody mistakes it for the real pricing engine once Phase 2 lands.
- [ ] Basic job list/detail views per role (respecting the permissions table)
- [ ] Master DB: raw CRUD screens for Job, JobStop, Account, User, PricingRule (Admin only)
- [ ] `JobEditLog` + mandatory-note enforcement for post-Delivered edits (build this now even though status transitions are limited in Phase 1 — the enforcement logic doesn't depend on later phases)

### Phase 2 — Pricing Engine
- [ ] Populate `PricingRule` table from the confirmed rate tables (Old/New/Higher Liability — three separate rate sheets, do not merge or assume symmetry between them)
- [ ] London/Central London postcode zone lookup table + matching logic
- [ ] Mileage calculation via Google Distance Matrix, summed across stops **in Ops-entered order** — no route optimization/reordering (confirmed decision)
- [ ] Overnight Hold surcharge: real time-based rule (collection time < 15:00), not a manual checkbox
- [ ] CX-fallback flagging: when mileage/vehicle combination falls outside fixed bands, flag job for manual CX average-cost entry, then apply `cxFallbackMultiplier` — **halt and prompt for Higher Liability multiplier value if triggered on a Higher Liability job; do not hardcode a guessed value** (open question, Section 8)
- [ ] Replace Phase 1's manual Quote field with system-calculated default, retaining Ops override capability

### Phase 3 — Dispatch + POD
- [ ] Driver assignment: `driverId`, `driverCost`, `eta` — transitions job to `DRIVER_ASSIGNED`
- [ ] Per-stop POD capture (`podSigneeName`, `podTimestamp`) on `JobStop`
- [ ] Job status derivation: `DELIVERED` only once all stops have `status = COMPLETE`

### Phase 4 — Notifications
**Do not start this phase until the open question in Section 8 (reuse existing pipeline vs. build new) is answered.** Building against the wrong assumption here risks discarded work.
- [ ] Auto-email triggers on: Booked, Driver Assigned (with ETA), Picked Up (per stop), Delivered
- [ ] Strict separation: internal notes (`JobEditLog.note`, `Account.bookingNotes`) must never appear in customer-facing email content — these are different fields/channels entirely, not a filtered view of the same data

### Phase 5 — Invoicing
- [ ] `InvoiceRun` creation (Monday/Thursday), Accounts selects Delivered+un-invoiced jobs
- [ ] Group into one `Invoice` per Account per run, one `InvoiceLine` per job
- [ ] VAT calculation (20% standard)
- [ ] Locking: creating an `InvoiceLine` for a job immediately and permanently locks that job (no further edits by anyone except Admin)

---

## 5. Explicit Non-Goals (do not build, even if it seems natural to add)

- International, hazardous, temperature-controlled job types
- CX-subcontracted jobs as a first-class job type (CX is used only as an external manual-entry data source for driver cost and POD hand-off)
- Driver payroll/remuneration/commissions
- Customer-facing tracking portal beyond the transactional emails in Phase 4
- Client-facing booking (internal tool only)
- Historical job data migration (only current Account records migrate — separate manual task, not a system feature)

---

## 6. Open Questions — Do Not Silently Resolve These in Code

1. **Higher Liability CX-fallback multiplier is unconfirmed.** If Phase 2 work reaches this point without an answer, stub it as a required manual entry with a visible warning, do not default to 1.3 or 1.25.
2. **CX-fallback scope** — unclear if the multiplier method applies only to the two documented cases (large vehicles 101+ miles, Overnight Hold before 15:00) or more broadly. Build for the documented cases only; flag anything else for manual override.
3. **Notification pipeline** — Phase 4 is blocked until it's confirmed whether to build new or integrate with the existing quote-automation/POD-automation pipelines already in production.
4. **SDC247 entity restructuring** — does not block Phases 1–3, but must be resolved before Invoice/company-detail fields are finalized in Phase 5, since it may affect VAT number, company name, and bank details on invoices.

---

## 7. Definition of Done for Week 10 Demo

A usable system where Ops can: create a job (single or multi-drop) with system-calculated pricing, assign a driver, capture POD per stop, and Accounts can run a Monday/Thursday consolidated invoice batch — all with server-enforced roles, audit logging, and the safety rules in Section 1 intact. Notifications (Phase 4) may lag behind if the open question isn't resolved in time — flag this explicitly rather than shipping a guessed implementation.
