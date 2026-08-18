# Pass 1 — Authentication (implemented)

Identity layer. **Pass 2 authorization has started on one route only** — see [pass2-guard-pattern.md](./pass2-guard-pattern.md). Do not replicate guards everywhere until that checkpoint is reviewed.

## What shipped

| Piece | Location |
|-------|----------|
| Neon Auth server + handler | `src/lib/auth/server.ts`, `src/app/api/auth/[...path]/route.ts` |
| Device fingerprint IP+UA | `src/lib/auth/device.ts` |
| KnownDevice upsert | `src/lib/auth/known-device.ts` |
| Pending login cookie (new device) | `src/lib/auth/pending-login.ts` |
| `getSessionUser()` | `src/lib/auth/session.ts` |
| Neon Auth admin helpers | `src/lib/auth/neon-admin.ts` (isolated cookie jar + `admin.createUser` / `listUsers` / `removeUser` / `setRole`) |
| Fail-closed invite/login gates | `src/lib/auth/invite-gates.ts` |
| Login + device OTP | `/login` |
| Invite accept + email OTP | `/invite/[token]` |
| Invite create API + UI | `POST /api/invites` (**Admin-only as of Pass 2 checkpoint**), `/admin/invites` |
| Invite email abstraction | `src/lib/email/sendInvite.ts` (Resend optional) |
| Schema | `User.authUserId`, `KnownDevice`, `InviteToken` |
| Invite-collision repro | `npm run test:invite-collision` → `scripts/repro-invite-collision.ts` |
| Probe cleanup | `npx tsx --env-file=.env scripts/cleanup-neon-probe-users.ts [--delete]` |
| Service-account bootstrap | `scripts/bootstrap-neon-service-account.ts` |

## Neon Console checklist (you must configure)

1. Auth enabled on the SDC (calm-poetry) project  
2. Paste **Auth URL** into `.env` as `NEON_AUTH_BASE_URL`  
3. Email sign-in ON; **Verify at sign-up** required; method **Verification code**  
4. Email OTP enabled for sign-in challenges  
5. **Public Neon sign-up (Beta reality):** Neon Auth still shows *“Anyone on the web can sign up… Support for restricted signups is coming soon.”* Restricted / Allow sign-up OFF is **not reliably available in Console yet** — that banner is expected today, not a missed Pass 1 step. **App-layer invite/login gates are the primary control** (see Security model). When Neon ships restricted signups, turn public sign-up OFF in Console (or `disable_sign_up` / CLI equivalent). Invite accept already uses `auth.admin.createUser`, not public `signUp.email`.  
6. Shared SMTP OK for OTP now; production → Resend per Neon checklist (do not hardcode shared SMTP forever)  
7. **Bootstrap Neon Auth admin service account** (required for invites):

   **Gotcha:** Neon Console → Auth → Users → **Create user** only collects Email + Name. It does **not** set a password / credential account. Our server signs in via `sign-in/email` (`neon-admin.ts`), so a Console-only user always fails with "Invalid email or password". Console also has **no** "set password" action. `admin.setUserPassword` exists but needs an *already authenticated* Neon admin session — useless for first bootstrap (chicken-and-egg).

   **Separate service account vs human Admin (recommended):**

   | Account | Purpose | Env |
   |---------|---------|-----|
   | `neon-service@…` (or similar) | Neon Auth Admin API only (`NEON_AUTH_ADMIN_*`) | `.env` / Vercel secrets |
   | `bipin@…` (human) | Day-to-day app login (Prisma `Role.ADMIN`) | Human password — **not** the service env |

   Do **not** reuse a burned password (e.g. `Bipin123!`) for either account. If the human used that password, rotate it separately (forget-password OTP / change-password once signed in).

   **Sign-up-based bootstrap (preferred):**

   1. Prefer a **dedicated** service email (e.g. `neon-service@samedayscourier.com`), not the human Admin inbox.  
   2. Create credentials with a known strong password via **public Neon Auth sign-up** *or* (once any admin session works) `admin.createUser` with `role: "admin"` — **not** Console Create user:  
      - One-shot: `POST {NEON_AUTH_BASE_URL}/sign-up/email` with JSON `{ "email", "password", "name" }`, then verify OTP if required; **or**  
      - Script: `SERVICE_EMAIL=… SERVICE_PASSWORD=… npx tsx --env-file=.env scripts/bootstrap-neon-service-account.ts --write-env` (uses current admin to `createUser` + `setRole(admin)`).  
   3. If you used public sign-up: Console → Auth → Users → ⋮ → **Make admin** (Neon Auth admin role, not app `Role.ADMIN`). The bootstrap script sets Better Auth `role=admin` via API when possible.  
   4. Put email + password into `NEON_AUTH_ADMIN_EMAIL` / `NEON_AUTH_ADMIN_PASSWORD` in `.env` (local) and Vercel (production). Restart so servers pick up env.  
   5. Smoke: `npm run test:invite-collision` — live `createUser` should succeed once sign-in works.  
   6. Keep the human Admin for `/login`. Optionally demote the human’s **Neon Auth** admin role to `user` if they no longer need Neon Admin APIs (app `Role.ADMIN` is separate — Prisma).

   **Alternatives once an admin session exists:** `admin.setUserPassword` on another user; or forget-password OTP if a credential row already exists. Console-created users typically have **no** credential — delete them and sign up / `createUser` instead.

8. Generate `NEON_AUTH_COOKIE_SECRET` (`openssl rand -base64 32`)

## Production secrets & rotation

Store `NEON_AUTH_ADMIN_EMAIL`, `NEON_AUTH_ADMIN_PASSWORD`, `NEON_AUTH_COOKIE_SECRET`, `DATABASE_URL`, and `NEON_AUTH_BASE_URL` only in the host secrets store (Vercel Project → Settings → Environment Variables, or equivalent). Never commit real values — `.env*` is gitignored; only `.env.example` (empty placeholders) is tracked.

Treat `NEON_AUTH_ADMIN_*` as an **account-takeover credential**: anyone with them can call Neon Auth Admin APIs (create/list/remove users, revoke sessions).

### Rotate service account (preferred: new dedicated email)

1. Generate a strong password: `openssl rand -base64 24`  
2. Create a **new** service user with that password (`sign-up/email` or `scripts/bootstrap-neon-service-account.ts`) → ensure Neon Auth **admin** role (Make admin / `setRole`)  
3. Update `NEON_AUTH_ADMIN_EMAIL` / `NEON_AUTH_ADMIN_PASSWORD` in **local `.env` and Vercel**  
4. Redeploy / restart so servers pick up the new env  
5. Smoke: `npm run test:invite-collision`  
6. Revoke the old service identity: demote or delete it in Console → Auth → Users. **Do not delete the human Admin** if that email is still used for login.  
7. If the human Admin ever shared the burned password, rotate the **human** password separately (OTP reset / change-password).

### Orphan Neon users (invite blockers)

If invite create/accept fail-closes because Neon already has the email: **Neon Console → Auth → Users → find email → delete user**, then re-invite. There is no in-app orphan delete UI. Scripts: `admin.removeUser` via `scripts/cleanup-neon-probe-users.ts` for known probe patterns, or Neon CLI/API.

## Security model (email pre-registration)

Public `signUp.email` is **not** used for invites. Attack surface closed as follows:

| Path | Behaviour |
|------|-----------|
| Invite accept | Isolated-jar `admin.createUser` with invitee-chosen password. If email already exists in Neon Auth → **hard fail** (no `signIn` fallback, no silent link). |
| Invite create (`POST /api/invites`) | **Admin-only** (`requireRole(Role.ADMIN)`). Rejects if Prisma already has `authUserId` **or** Neon Auth already has that email (`admin.listUsers`). |
| Login | Requires `authUserId` already set (invite completed). Never links Neon identity onto an uninvited / incomplete Prisma row. |
| `getSessionUser()` | Resolves **only** by `authUserId`. No email auto-link. |

### Residual risks

- While Neon public sign-up remains open (Beta), anyone can create an **orphan Neon Auth identity** via Neon’s `sign-up/email` endpoint. That identity **cannot** enter the app (`getSessionUser` / login require a Prisma row with matching `authUserId`). Residual harm is invite friction until an Admin deletes the orphan in Console.  
- Neon Auth Admin APIs require a Neon Auth **admin** role session (not app `Role.ADMIN`). Invites depend on `NEON_AUTH_ADMIN_*`; protect and rotate those secrets.  
- Concurrent invite-accepts are serialized by a process-local mutex. Multi-instance (multiple Vercel lambdas) still race at Neon on the same email (one createUser wins; the other fail-closes).  
- Neon Auth rate-limits rapid service-account `signIn` cycles. Bursts fail-closed with **503** and a clear retry message for Admins (`NEON_AUTH_RATE_LIMIT_USER_MESSAGE` / invite gate copy). **Lookup retries** with backoff; **`createUser` never retries on 429** (duplicate-user risk if Neon accepted the write).  
- Device OTP still goes to the account email — email inbox compromise remains out of scope for this layer.

## Fingerprint (locked)

`SHA-256(normalizeIp(ip) + "|" + normalizeUa(userAgent))`

New fingerprint after password OK → session revoked → Email OTP `sign-in` → on success record `KnownDevice`.

## Invite (locked)

Admin posts name + email + role → Prisma user + token → `inviteUrl`. Invitee sets password; Admin never chooses/transmits one. Neon credential is created via `admin.createUser` at accept time.

## Next

Pass 2 guard pattern is on `POST /api/invites` only — **review before full replication** ([pass2-guard-pattern.md](./pass2-guard-pattern.md)).
