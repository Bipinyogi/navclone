# Phase 1 enforcement checklist

**Schema smoke (`npm run test:schema`) ≠ Phase 1 done.**

**Pass 1 (authentication) is implemented** — see [pass1-auth.md](./pass1-auth.md).

**Pass 2 (authorization) — implemented:** `withRoleGuard` on all job/account/Master DB API routes. CI runs `npm run check:api-guards`. See [pass2-guard-pattern.md](./pass2-guard-pattern.md).

---

## What the schema smoke already covers

| Check | Enforced where |
|-------|----------------|
| Unique `User.email` | Postgres unique |
| Unique `Job.docketRef` | Postgres unique |
| Unique `InvoiceLine.jobId` (one line per job) | Postgres unique |
| `Job.accountId` / `Job.createdById` FKs | Postgres FK |
| Invalid `Role` (and other enums) rejected | Postgres enum |
| Job default `BOOKED`, stop default `PENDING`, `vatTreatment` default `20` | Prisma/DB defaults |
| `quote` and `driverCost` store different values independently | Separate columns only |

---

## Section 1 / 2 — server enforcement status

### Section 1 — ground rules

- [x] **Server-side only:** business rules reject at API layer (`validateJobEdit`, route guards)
- [x] **Money never ambiguous:** `quote` / `driverCost` patched independently in `src/lib/jobs/edit-log.ts`
- [x] **Attribution:** job create sets `createdById`; patches write `JobEditLog` via `applyJobPatchWithLogs`

### Section 2 — roles

- [x] **Guards on APIs:** `withRoleGuard` on all routes under `src/app/api/` (except auth proxy)
- [x] Unauthenticated → 401 on job/account/master-db APIs
- [x] **OPS** view/create/edit jobs (pre-Invoiced lock); no Master DB
- [x] **ACCOUNTS** read-only jobs; POST/PATCH/DELETE → 403
- [x] **ADMIN** Master DB + account writes + post-Invoiced job edits (with audit note)
- [ ] Full capability matrix covered by automated API tests (partial — see smoke scripts below)

### Safety-critical lifecycle rules

- [x] **Mandatory note post-Delivered (all roles incl. Admin):** `validateJobEdit` in `src/lib/jobs/enforcement.ts`
- [x] **Quote / job lock at Invoiced:** non-Admin blocked; Ops cannot edit quote when invoiced; Admin may edit with note
- [x] **InvoiceLine immutability:** `POST /api/master-db/invoice-lines` sets `INVOICED` + locks non-Admin edits
- [x] **Accounts cannot mutate jobs** — write routes OPS+ADMIN only
- [ ] Status transitions respect full Phase 1 product flow (limited transitions in Phase 1)
- [x] **Master DB job/stop writes → JobEditLog:** `applyJobPatchWithLogs` / `applyJobStopPatchWithLogs`

### Admin vs audit rules

- [x] Admin must supply note when status ≥ DELIVERED (no bypass)
- [x] Master DB job PATCH cannot skip logging (handler always calls edit-log helpers)

### API tests

- [x] Unit: `npm run test:phase1-enforcement` (note rejection, invoiced lock, InvoiceLine gate)
- [x] HTTP: `npm run test:phase1-enforcement-http` (Master DB, note, InvoiceLine, ACCOUNTS denial)
- [x] Pass 2 guard matrix: `npm run test:pass2-guard` / `npm run test:pass2-invite-http`

---

## When Phase 1 foundation is “verified”

1. Schema smoke green: `npm run test:schema`
2. CI green: `.github/workflows/ci.yml` (`check:api-guards`, unit tests, `tsc`)
3. HTTP evidence with dev server: `test:phase1-enforcement-http`, `test:pass2-invite-http`

Remaining Phase 1 product work (outside this enforcement pass): job list/detail UI for Ops, full status workflow UI, Accounts invoice-run UI (Phase 5).
