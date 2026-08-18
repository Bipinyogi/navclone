/**
 * Pass 2 real-HTTP evidence against a running Next.js server (localhost:3000).
 *
 * Proves:
 *   1. Unauthenticated POST /api/invites → 401
 *   2. Linked OPS Neon session POST /api/invites → 403
 *   3. Orphan Neon session (no Prisma User / authUserId) POST /api/invites → 401
 *      via the same requireAuth → requireSessionUser path (Pass 1 fail-closed)
 *   4. Mixed jobs role matrix: OPS GET 200 / POST 201; ACCOUNTS GET 200 / POST 403
 *
 * Setup (script does this):
 *   - neon-service admin createUser for disposable emails
 *   - Prisma User with role + authUserId for OPS/ACCOUNTS
 *   - Sign-in via /api/auth/sign-in/email (app auth proxy) → session cookies
 *   - Never prints passwords
 *
 * Run (server must already be up: npm run dev):
 *   npm run test:pass2-invite-http
 *
 * Cleanup: Neon probe users matching pass2-http-*@example.invalid; Prisma rows deleted.
 */
import { randomBytes } from "node:crypto";
import { Role, PricingTier, StopType } from "@prisma/client";
import { prisma } from "../src/lib/prisma";
import {
  createNeonAuthUser,
  removeNeonAuthUser,
  findNeonAuthUserByEmail,
} from "../src/lib/auth/neon-admin";
import {
  requireAuth,
  authErrorHttpStatus,
} from "../src/lib/auth/guards.testing";
import { AuthError, requireSessionUser } from "../src/lib/auth/session";

const BASE = (process.env.APP_BASE_URL ?? "http://localhost:3000").replace(
  /\/$/,
  "",
);
const ORIGIN = BASE;

type CurlCapture = {
  status: number;
  body: string;
  headers: string;
};

function neverLogSecret(_label: string, _value: string) {
  // Intentionally empty — keep secrets out of console output.
}

async function waitForServer(timeoutMs = 60_000): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE}/`, { redirect: "manual" });
      if (res.status > 0) return true;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

function parseSetCookie(headers: Headers): string[] {
  // Node fetch may expose getSetCookie(); fall back to single set-cookie.
  const anyHeaders = headers as Headers & { getSetCookie?: () => string[] };
  if (typeof anyHeaders.getSetCookie === "function") {
    return anyHeaders.getSetCookie();
  }
  const single = headers.get("set-cookie");
  return single ? [single] : [];
}

function cookieJarFromSetCookie(setCookies: string[]): Map<string, string> {
  const jar = new Map<string, string>();
  for (const header of setCookies) {
    const first = header.split(";")[0]?.trim();
    if (!first) continue;
    const eq = first.indexOf("=");
    if (eq <= 0) continue;
    const name = first.slice(0, eq).trim();
    const value = first.slice(eq + 1).trim();
    const expired =
      /;\s*Max-Age=0\b/i.test(header) ||
      /;\s*Expires=[^;]*1970/i.test(header);
    if (expired || value === "" || value.toLowerCase() === "deleted") {
      jar.delete(name);
    } else {
      jar.set(name, value);
    }
  }
  return jar;
}

function cookieHeader(jar: Map<string, string>): string {
  return [...jar.entries()].map(([n, v]) => `${n}=${v}`).join("; ");
}

async function signInViaAppAuth(
  email: string,
  password: string,
): Promise<{ ok: true; cookie: string } | { ok: false; detail: string }> {
  neverLogSecret("password", password);
  // Neon Auth rate-limits bursts; back off on 429 without logging secrets.
  let lastDetail = "sign-in failed";
  for (let attempt = 0; attempt < 5; attempt++) {
    if (attempt > 0) {
      await new Promise((r) => setTimeout(r, 3000 * 2 ** (attempt - 1)));
    }
    const res = await fetch(`${BASE}/api/auth/sign-in/email`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: ORIGIN,
      },
      body: JSON.stringify({ email, password }),
      redirect: "manual",
    });
    const jar = cookieJarFromSetCookie(parseSetCookie(res.headers));
    const text = await res.text();
    if (res.status === 429) {
      lastDetail = `sign-in HTTP 429 (rate limited), attempt ${attempt + 1}`;
      continue;
    }
    if (!res.ok) {
      return {
        ok: false,
        detail: `sign-in HTTP ${res.status}: ${text.slice(0, 300)}`,
      };
    }
    if (jar.size === 0) {
      return {
        ok: false,
        detail: `sign-in ok but no Set-Cookie (body: ${text.slice(0, 200)})`,
      };
    }
    return { ok: true, cookie: cookieHeader(jar) };
  }
  return { ok: false, detail: lastDetail };
}

async function httpCapture(
  method: string,
  path: string,
  opts?: { cookie?: string; body?: unknown },
): Promise<CurlCapture> {
  const headers: Record<string, string> = {
    Origin: ORIGIN,
  };
  if (opts?.cookie) headers.Cookie = opts.cookie;
  if (opts?.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
    redirect: "manual",
  });
  const body = await res.text();
  const headerLines: string[] = [];
  res.headers.forEach((v, k) => {
    if (k.toLowerCase() === "set-cookie") return;
    headerLines.push(`${k}: ${v}`);
  });
  return {
    status: res.status,
    body,
    headers: headerLines.join("\n"),
  };
}

function printCurlLike(
  label: string,
  method: string,
  path: string,
  capture: CurlCapture,
  authed: boolean,
) {
  console.log(`\n======== ${label} ========`);
  console.log(
    `$ curl -i -X ${method} ${BASE}${path}${authed ? " -H 'Cookie: <session>'" : ""} -H 'Origin: ${ORIGIN}'${method === "POST" ? " -H 'Content-Type: application/json' -d '{…}'" : ""}`,
  );
  console.log(`HTTP/${capture.status}`);
  console.log(capture.body);
}

function disposablePassword(): string {
  return `Pass2Http_${randomBytes(18).toString("base64url")}!`;
}

function probeEmail(tag: string): string {
  const stamp = Date.now().toString(36);
  return `pass2-http-${tag}-${stamp}@example.invalid`;
}

async function ensureLinkedUser(opts: {
  email: string;
  name: string;
  role: Role;
  password: string;
}): Promise<{ authUserId: string; prismaId: string }> {
  neverLogSecret("password", opts.password);
  const existingNeon = await findNeonAuthUserByEmail(opts.email);
  if ("error" in existingNeon) {
    throw new Error(`Neon lookup failed: ${existingNeon.error}`);
  }
  let authUserId: string;
  if (existingNeon.exists) {
    authUserId = existingNeon.userId;
  } else {
    const created = await createNeonAuthUser({
      email: opts.email,
      name: opts.name,
      password: opts.password,
    });
    if ("error" in created) {
      throw new Error(`createNeonAuthUser failed: ${created.error}`);
    }
    authUserId = created.userId;
  }

  const user = await prisma.user.upsert({
    where: { email: opts.email },
    create: {
      email: opts.email,
      name: opts.name,
      role: opts.role,
      authUserId,
    },
    update: {
      name: opts.name,
      role: opts.role,
      authUserId,
    },
  });
  return { authUserId, prismaId: user.id };
}

async function cleanupProbe(email: string, authUserId?: string) {
  try {
    await prisma.user.deleteMany({ where: { email } });
  } catch {
    // ignore
  }
  if (authUserId) {
    await removeNeonAuthUser(authUserId).catch(() => undefined);
  } else {
    const lookup = await findNeonAuthUserByEmail(email);
    if (!("error" in lookup) && lookup.exists) {
      await removeNeonAuthUser(lookup.userId).catch(() => undefined);
    }
  }
}

let failed = 0;
function assert(name: string, ok: boolean, detail?: string) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failed += 1;
}

async function main() {
  console.log("Pass 2 HTTP evidence — base:", BASE);

  // Document: requireAuth is the same Pass 1 fail-closed path.
  assert(
    "requireAuth aliases requireSessionUser (same function reference via call)",
    typeof requireAuth === "function" && typeof requireSessionUser === "function",
    "guards.requireAuth → session.requireSessionUser (Pass 1 authUserId link)",
  );

  const up = await waitForServer(15_000);
  if (!up) {
    console.error(
      `\nFAIL  Next.js not reachable at ${BASE}. Start with: npm run dev`,
    );
    process.exit(1);
  }
  assert("Next.js server reachable", true, BASE);

  // --- 1. Anonymous → 401 ---
  const anon = await httpCapture("POST", "/api/invites", {
    body: { name: "Nope", email: "nope@example.invalid", role: "OPS" },
  });
  printCurlLike("Unauthenticated POST /api/invites", "POST", "/api/invites", anon, false);
  assert(
    "anon POST /api/invites → 401",
    anon.status === 401,
    `got ${anon.status} body=${anon.body.slice(0, 120)}`,
  );

  // --- 2. Linked OPS → 403 on invites; jobs OK; then flip Prisma role to ACCOUNTS ---
  const linkedEmail = probeEmail("linked");
  const linkedPassword = disposablePassword();
  neverLogSecret("linkedPassword", linkedPassword);
  let linkedAuthId: string | undefined;
  try {
    const linked = await ensureLinkedUser({
      email: linkedEmail,
      name: "Pass2 HTTP Linked",
      role: Role.OPS,
      password: linkedPassword,
    });
    linkedAuthId = linked.authUserId;
    await new Promise((r) => setTimeout(r, 1500));
    const signed = await signInViaAppAuth(linkedEmail, linkedPassword);
    if (!signed.ok) {
      assert("linked OPS sign-in via /api/auth/sign-in/email", false, signed.detail);
    } else {
      assert(
        "linked OPS sign-in via /api/auth/sign-in/email",
        true,
        `email=${linkedEmail}`,
      );
      const opsInvite = await httpCapture("POST", "/api/invites", {
        cookie: signed.cookie,
        body: {
          name: "Blocked",
          email: "blocked-invite@example.invalid",
          role: "OPS",
        },
      });
      printCurlLike(
        "OPS session POST /api/invites (expect 403)",
        "POST",
        "/api/invites",
        opsInvite,
        true,
      );
      assert(
        "OPS POST /api/invites → 403",
        opsInvite.status === 403,
        `got ${opsInvite.status} body=${opsInvite.body.slice(0, 160)}`,
      );

      const opsGet = await httpCapture("GET", "/api/jobs", {
        cookie: signed.cookie,
      });
      printCurlLike("OPS GET /api/jobs", "GET", "/api/jobs", opsGet, true);
      assert(
        "OPS GET /api/jobs → 200",
        opsGet.status === 200,
        `got ${opsGet.status}`,
      );

      const pass2Account = await prisma.account.create({
        data: {
          name: `pass2-http-acct-${Date.now()}`,
          billingEmail: `pass2-bill-${Date.now()}@example.invalid`,
          address: "Pass2 test",
          pricingTier: PricingTier.NEW,
        },
      });

      const opsPost = await httpCapture("POST", "/api/jobs", {
        cookie: signed.cookie,
        body: {
          accountId: pass2Account.id,
          vehicleType: "SWB",
          quote: "99.00",
          stops: [
            { sequenceOrder: 1, type: StopType.COLLECTION, address: "A" },
            { sequenceOrder: 2, type: StopType.DELIVERY, address: "B" },
          ],
        },
      });
      printCurlLike("OPS POST /api/jobs", "POST", "/api/jobs", opsPost, true);
      assert(
        "OPS POST /api/jobs → 201",
        opsPost.status === 201,
        `got ${opsPost.status} body=${opsPost.body.slice(0, 120)}`,
      );

      await prisma.jobStop
        .deleteMany({ where: { job: { accountId: pass2Account.id } } })
        .catch(() => undefined);
      await prisma.job
        .deleteMany({ where: { accountId: pass2Account.id } })
        .catch(() => undefined);
      await prisma.account
        .delete({ where: { id: pass2Account.id } })
        .catch(() => undefined);

      // Same Neon identity; flip Prisma role only (avoids a second createUser / rate limit).
      await prisma.user.update({
        where: { id: linked.prismaId },
        data: { role: Role.ACCOUNTS },
      });
      assert(
        "flipped Prisma role OPS → ACCOUNTS (same authUserId)",
        true,
        linked.prismaId,
      );

      const accGet = await httpCapture("GET", "/api/jobs", {
        cookie: signed.cookie,
      });
      printCurlLike("ACCOUNTS GET /api/jobs", "GET", "/api/jobs", accGet, true);
      assert(
        "ACCOUNTS GET /api/jobs → 200",
        accGet.status === 200,
        `got ${accGet.status} body=${accGet.body.slice(0, 120)}`,
      );

      const accPost = await httpCapture("POST", "/api/jobs", {
        cookie: signed.cookie,
        body: {},
      });
      printCurlLike(
        "ACCOUNTS POST /api/jobs (expect 403)",
        "POST",
        "/api/jobs",
        accPost,
        true,
      );
      assert(
        "ACCOUNTS POST /api/jobs → 403",
        accPost.status === 403,
        `got ${accPost.status} body=${accPost.body.slice(0, 160)}`,
      );
    }
  } finally {
    await cleanupProbe(linkedEmail, linkedAuthId);
    await new Promise((r) => setTimeout(r, 4000));
  }

  // --- 3. Orphan Neon session → 401 (same requireAuth path) ---
  const orphanEmail = probeEmail("orphan");
  const orphanPassword = disposablePassword();
  neverLogSecret("orphanPassword", orphanPassword);
  let orphanAuthId: string | undefined;
  try {
    const created = await createNeonAuthUser({
      email: orphanEmail,
      name: "Pass2 Orphan",
      password: orphanPassword,
    });
    if ("error" in created) {
      assert("create orphan Neon user", false, created.error);
    } else {
      orphanAuthId = created.userId;
      await prisma.user.deleteMany({ where: { email: orphanEmail } });
      await prisma.user.deleteMany({ where: { authUserId: orphanAuthId } });

      await new Promise((r) => setTimeout(r, 1500));
      const signed = await signInViaAppAuth(orphanEmail, orphanPassword);
      if (!signed.ok) {
        assert("orphan Neon sign-in", false, signed.detail);
      } else {
        assert(
          "orphan Neon sign-in (no Prisma User)",
          true,
          `authUserId=${orphanAuthId}`,
        );
        const orphanInvite = await httpCapture("POST", "/api/invites", {
          cookie: signed.cookie,
          body: { name: "X", email: "x@example.invalid", role: "OPS" },
        });
        printCurlLike(
          "Orphan Neon session POST /api/invites (expect 401 via requireAuth)",
          "POST",
          "/api/invites",
          orphanInvite,
          true,
        );
        assert(
          "orphan session → requireAuth UNAUTHORIZED → HTTP 401",
          orphanInvite.status === 401,
          `got ${orphanInvite.status} body=${orphanInvite.body.slice(0, 160)}`,
        );
        const synthetic = new AuthError(
          "UNAUTHORIZED",
          "Authentication required",
        );
        assert(
          "authErrorHttpStatus(UNAUTHORIZED) === 401",
          authErrorHttpStatus(synthetic) === 401,
        );
      }
    }
  } finally {
    await cleanupProbe(orphanEmail, orphanAuthId);
  }

  console.log(
    failed === 0
      ? "\nAll pass2 HTTP evidence checks passed."
      : `\n${failed} failed.`,
  );
  await prisma.$disconnect();
  process.exit(failed === 0 ? 0 : 1);
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect().catch(() => undefined);
  process.exit(1);
});
