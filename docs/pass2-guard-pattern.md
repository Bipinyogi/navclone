# Pass 2 — Guard pattern

**Status:** Replicated across job/account APIs and Master DB (Admin-only). Enforcement rules live in `src/lib/jobs/enforcement.ts`.

## Helpers

| Helper | File | Who may import |
|--------|------|----------------|
| **`withRoleGuard(roles, handler)`** | `src/lib/auth/guards.ts` | **`src/app/api/**` route handlers only** |
| `assertRole`, `requireRole`, `requireAuth`, `authErrorHttpStatus` | `src/lib/auth/guards.testing.ts` | Test scripts only |
| (implementation) | `src/lib/auth/guards-core.ts` | Internal |

**Enforcement:** `npm run check:api-guards` (also in GitHub Actions CI).

## Applied routes

| Route | Guard | Notes |
|-------|-------|-------|
| `POST /api/invites` | `[ADMIN]` | Invite create |
| `GET /api/jobs` | `[OPS, ACCOUNTS, ADMIN]` | Job list |
| `POST /api/jobs` | `[OPS, ADMIN]` | Job create |
| `GET/PATCH/DELETE /api/jobs/[id]` | GET all roles; write OPS+ADMIN | PATCH uses `validateJobEdit` |
| `GET /api/accounts` | `[OPS, ACCOUNTS, ADMIN]` | Read for booking |
| `POST /api/accounts` | `[ADMIN]` | Account create |
| `GET/PATCH/DELETE /api/accounts/[id]` | GET all; write `[ADMIN]` | |
| `/api/master-db/**` | `[ADMIN]` | Raw CRUD; job/stop PATCH → `JobEditLog` |
| `POST /api/master-db/invoice-lines` | `[ADMIN]` | Locks job (Phase 1 evidence) |

Dynamic `[id]` routes wrap `withRoleGuard` inside the exported handler (params closure).

## Smoke

```bash
npm run check:api-guards
npm run test:pass2-guard
npm run test:phase1-enforcement
npm run test:pass2-invite-http      # dev server + .env
npm run test:phase1-enforcement-http
```
