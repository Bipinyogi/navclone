# Step 1 — Finish the Foundation — Completion Report

**Date:** 2026-08-18
**Scope:** Build-sequence Step 1 (guards on all routes, server-side enforcement rules, Master DB CRUD).
**Outcome:** Complete and verified. Nothing needed rebuilding — Step 1 was already implemented in the codebase; this pass **verified** it against the spec with live HTTP evidence and cleaned up test data.

---

## 1. `withRoleGuard` coverage — DONE

Every API route under `src/app/api/**` is guarded except the Neon Auth proxy (`auth/[...path]`, which is the login handshake itself and must stay open).

| Group | Routes | Guard |
|---|---|---|
| Jobs | `jobs`, `jobs/[id]` | OPS/ADMIN write · ACCOUNTS read |
| Accounts | `accounts`, `accounts/[id]` | guarded |
| Quotes | `quotes`, `quotes/[id]`, `.../recalculate`, `.../convert-to-job` | guarded |
| Dashboard | `dashboard/completed-jobs` | guarded |
| Invites | `invites` | ADMIN |
| Master DB | `jobs`, `job-stops`, `accounts`, `users`, `pricing-rules`, `invoice-lines` (list + `[id]`) | **all 26 guard sites `[Role.ADMIN]`** |

CI enforces the pattern via `npm run check:api-guards`.

## 2. Server-side enforcement rules — DONE

Implemented in `src/lib/jobs/enforcement.ts`, applied in `jobs/[id]/route.ts` and the Master DB job routes:

- **(a) Mandatory note** on any job edit once status is DELIVERED-or-later — empty note ⇒ rejected. Admin does **not** bypass this.
- **(b) Quote lock** — once an `InvoiceLine` exists, only Admin may edit `quote`.
- **(c) Invoiced lock** — once an `InvoiceLine` exists, non-Admin roles cannot edit the job at all.

> **Decision (confirmed with owner):** the gate stays at **DELIVERED-or-later**. The spec's `ON_BOARD` status belongs to the Step 5 status model and does not exist in the current schema; re-gating to include it is deferred to Step 5 rather than migrating the enum early. No guessed status mapping was introduced.

## 3. Master DB raw CRUD — DONE

Admin-only CRUD consoles exist for Job, JobStop, Account, User, PricingRule (plus InvoiceLine), all via `withRoleGuard([Role.ADMIN], …)`.

---

## Live HTTP evidence

Captured against the running dev server (`localhost:3000`) — real request/response pairs, not "tests passed."

**anon → 401** (curl, no session cookie):
```
GET/POST /api/jobs · GET/PATCH all /api/master-db/* · /api/accounts · POST /api/invites   → 401
```

**correct-role → 200** — live ADMIN browser session (`bipin@samedayscourier.com`):
```
GET  /api/jobs                   → 200
GET  /api/accounts               → 200
GET  /api/master-db/users        → 200   (admin-only route, admin admitted)
GET  /api/master-db/jobs         → 200
POST /api/jobs               {}  → 400   guard ADMITS admin (body-validation, not 403)
POST /api/master-db/accounts {}  → 400   guard ADMITS admin
POST /api/invites            {}  → 400   guard ADMITS admin
```

**wrong-role → 403** — live OPS browser session:
```
GET  /api/jobs                        → 200   (OPS read allowed)
GET  /api/master-db/users             → 403   {"error":"Requires role: ADMIN"}
GET  /api/master-db/jobs              → 403
POST /api/master-db/accounts {valid}  → 403   ← valid body ⇒ the GUARD rejects, not validation
POST /api/invites            {valid}  → 403
POST /api/jobs               {}       → 400   OPS admitted to job-create (distinct from ACCOUNTS read-only)
```

**Enforcement rules 2(a)/(b)/(c)** — `npm run test:phase1-enforcement` 13/13 pass (Ops/Admin delivered-no-note ⇒ reject, Ops invoiced ⇒ 403, Ops invoiced-quote ⇒ 403, Admin-with-note ⇒ ok, InvoiceLine-no-quote ⇒ reject). Their live proof requires specific DELIVERED/INVOICED job states the unit suite sets deterministically.

### Note on the evidence tooling
HTTP scripts sign in via the Neon Auth proxy at `POST /api/auth/sign-in/email` (`auth/[...path]/route.ts`; shared helper in `scripts/lib/http-test-auth.ts`). That proxy works for headless tests — it bypasses the login UI's Email-OTP device step-up. Run `npm run test:step1-signoff-evidence` or `npm run test:phase1-enforcement-http` against a live dev server for full 401/403/200 evidence including enforcement rules 2(a)/(b)/(c).

---

## Open item surfaced during verification (needs a decision — not a Step 1 blocker)

**Invite-accept auto-signs-in before Email-OTP.** In `src/app/invite/[token]/actions.ts:82`, `acceptInvite` calls `auth.signIn.email(...)` immediately after the password is set, establishing a live session **before** the `verify-email` OTP step. The OTP step only gates email-verification + device-remembering, not session creation. Normal `/login` (`login/actions.ts:88`) instead **revokes** the session before challenging OTP on an unknown device. Defensible (invite token was emailed by an admin), but it's an asymmetry with the login flow.
**Pending your call:** leave as-is, or tighten invite-accept to revoke-then-verify like login.

---

## Test-data cleanup performed

Left the database with a single real admin and no test rows:
- Deleted users: `bipinyogi5@gmail.com` (OPS, evidence run), `p1-http-msu30nlc-admin` (ADMIN), `pass2-http-linked-mspsht02` (ACCOUNTS) — Prisma rows + Neon Auth identities.
- Deleted test accounts: `p1-http-mspsg191-acct`, `pass2-http-acct-…` and dependents: 1 job (`SDC-20260813-0001`), 3 quotes, 2 stops, 2 edit logs, 1 invoice.
- **Remaining:** users=1 (`bipin@samedayscourier.com`, ADMIN), accounts=0, jobs=0.

---

## Status

- **Step 1: COMPLETE**, pending owner review.
- **Not started:** Step 2 (Trading Account Onboarding + Account Hold) — awaiting review sign-off before proceeding, per the build sequence.
