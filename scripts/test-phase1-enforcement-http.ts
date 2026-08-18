/**
 * Phase 1 enforcement — live HTTP evidence (requires npm run dev + .env).
 *
 * Proves:
 *   - Master DB GET/PATCH Admin-only (OPS → 403)
 *   - Admin Delivered job PATCH without note → 400
 *   - Admin Master DB PATCH with note → 200 + JobEditLog row
 *   - InvoiceLine creation locks job; Ops PATCH → 403
 *   - ACCOUNTS POST /api/jobs → 403
 *
 * Run: npm run test:phase1-enforcement-http
 */
import { randomBytes } from "node:crypto";
import { JobStatus, Role } from "@prisma/client";
import { prisma } from "../src/lib/prisma";
import {
  createNeonAuthUser,
  removeNeonAuthUser,
  findNeonAuthUserByEmail,
} from "../src/lib/auth/neon-admin";

const BASE = (process.env.APP_BASE_URL ?? "http://localhost:3000").replace(
  /\/$/,
  "",
);
const ORIGIN = BASE;
const prefix = `p1-http-${Date.now().toString(36)}`;

let failed = 0;
const cleanup: Array<() => Promise<void>> = [];

function assert(name: string, ok: boolean, detail?: string) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failed += 1;
}

function disposablePassword(): string {
  return `P1Http_${randomBytes(18).toString("base64url")}!`;
}

function probeEmail(tag: string): string {
  return `${prefix}-${tag}@example.invalid`;
}

async function waitForServer(timeoutMs = 30_000): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE}/`, { redirect: "manual" });
      if (res.status > 0) return true;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

function parseSetCookie(headers: Headers): string[] {
  const h = headers as Headers & { getSetCookie?: () => string[] };
  if (typeof h.getSetCookie === "function") return h.getSetCookie();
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
    jar.set(first.slice(0, eq).trim(), first.slice(eq + 1).trim());
  }
  return jar;
}

function cookieHeader(jar: Map<string, string>): string {
  return [...jar.entries()].map(([n, v]) => `${n}=${v}`).join("; ");
}

async function signIn(
  email: string,
  password: string,
): Promise<string | null> {
  for (let attempt = 0; attempt < 5; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 2000 * attempt));
    const res = await fetch(`${BASE}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGIN },
      body: JSON.stringify({ email, password }),
      redirect: "manual",
    });
    if (res.status === 429) continue;
    if (!res.ok) return null;
    const jar = cookieJarFromSetCookie(parseSetCookie(res.headers));
    if (jar.size === 0) return null;
    return cookieHeader(jar);
  }
  return null;
}

async function http(
  method: string,
  path: string,
  opts?: { cookie?: string; body?: unknown },
) {
  const headers: Record<string, string> = { Origin: ORIGIN };
  if (opts?.cookie) headers.Cookie = opts.cookie;
  if (opts?.body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
    redirect: "manual",
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    // non-json
  }
  return { status: res.status, text, json };
}

async function ensureLinkedUser(opts: {
  tag: string;
  role: Role;
}): Promise<{ email: string; password: string; cookie: string; prismaId: string }> {
  const email = probeEmail(opts.tag);
  const password = disposablePassword();
  let authUserId: string;
  const existing = await findNeonAuthUserByEmail(email);
  if ("error" in existing) throw new Error(existing.error);
  if (existing.exists) {
    authUserId = existing.userId;
  } else {
    const created = await createNeonAuthUser({
      email,
      name: `P1 ${opts.tag}`,
      password,
    });
    if ("error" in created) throw new Error(created.error);
    authUserId = created.userId;
  }

  const user = await prisma.user.upsert({
    where: { email },
    create: {
      email,
      name: `P1 ${opts.tag}`,
      role: opts.role,
      authUserId,
    },
    update: { role: opts.role, authUserId },
  });

  cleanup.push(async () => {
    await prisma.user.deleteMany({ where: { email } }).catch(() => undefined);
    await removeNeonAuthUser(authUserId).catch(() => undefined);
  });

  await new Promise((r) => setTimeout(r, 1200));
  const cookie = await signIn(email, password);
  if (!cookie) throw new Error(`sign-in failed for ${email}`);
  return { email, password, cookie, prismaId: user.id };
}

async function main() {
  console.log("Phase 1 enforcement HTTP — base:", BASE);

  if (!(await waitForServer())) {
    console.error(`Next.js not reachable at ${BASE}. Run: npm run dev`);
    process.exit(1);
  }

  const admin = await ensureLinkedUser({ tag: "admin", role: Role.ADMIN });
  const ops = await ensureLinkedUser({ tag: "ops", role: Role.OPS });

  let accountId = "";
  let jobId = "";

  try {
    const accRes = await http("POST", "/api/master-db/accounts", {
      cookie: admin.cookie,
      body: {
        name: `${prefix}-acct`,
        billingEmail: `${prefix}-bill@example.invalid`,
        address: "1 Test Lane",
        pricingTier: "NEW",
      },
    });
    assert("Admin POST master-db account → 201", accRes.status === 201);
    accountId = String((accRes.json.account as { id: string })?.id ?? "");
    cleanup.push(async () => {
      if (accountId) {
        await prisma.job.deleteMany({ where: { accountId } }).catch(() => undefined);
        await prisma.account.deleteMany({ where: { id: accountId } }).catch(() => undefined);
      }
    });

    const opsMaster = await http("GET", "/api/master-db/jobs", {
      cookie: ops.cookie,
    });
    assert("OPS GET master-db jobs → 403", opsMaster.status === 403);

    const jobRes = await http("POST", "/api/jobs", {
      cookie: ops.cookie,
      body: {
        accountId,
        vehicleType: "SWB",
        quote: "150.00",
        stops: [
          { sequenceOrder: 1, type: "COLLECTION", address: "A" },
          { sequenceOrder: 2, type: "DELIVERY", address: "B" },
        ],
      },
    });
    assert("OPS POST /api/jobs → 201", jobRes.status === 201, String(jobRes.status));
    jobId = String((jobRes.json.job as { id: string })?.id ?? "");

    await prisma.job.update({
      where: { id: jobId },
      data: { status: JobStatus.DELIVERED },
    });

    const noNote = await http("PATCH", `/api/jobs/${jobId}`, {
      cookie: admin.cookie,
      body: { vehicleType: "LWB" },
    });
    assert(
      "Admin PATCH Delivered job without note → 400",
      noNote.status === 400,
      noNote.text.slice(0, 120),
    );

    const withNote = await http("PATCH", `/api/master-db/jobs/${jobId}`, {
      cookie: admin.cookie,
      body: { note: "Master DB correction", vehicleType: "MWB" },
    });
    assert(
      "Admin Master DB PATCH Delivered with note → 200",
      withNote.status === 200,
      withNote.text.slice(0, 120),
    );

    const logCount = await prisma.jobEditLog.count({
      where: { jobId, editedById: admin.prismaId },
    });
    assert("Master DB job PATCH wrote JobEditLog", logCount >= 1, `count=${logCount}`);

    const invRes = await http("POST", "/api/master-db/invoice-lines", {
      cookie: admin.cookie,
      body: { jobId },
    });
    assert(
      "Admin POST invoice-lines → 201",
      invRes.status === 201,
      invRes.text.slice(0, 120),
    );

    const opsQuoteLocked = await http("PATCH", `/api/jobs/${jobId}`, {
      cookie: ops.cookie,
      body: { note: "Ops quote try", quote: "999.00" },
    });
    assert(
      "OPS PATCH invoiced job quote → 403",
      opsQuoteLocked.status === 403,
      opsQuoteLocked.text.slice(0, 120),
    );

    const opsLocked = await http("PATCH", `/api/jobs/${jobId}`, {
      cookie: ops.cookie,
      body: { note: "Ops try", vehicleType: "XLWB" },
    });
    assert(
      "OPS PATCH invoiced job (any field) → 403",
      opsLocked.status === 403,
      opsLocked.text.slice(0, 120),
    );

    await prisma.user.update({
      where: { id: ops.prismaId },
      data: { role: Role.ACCOUNTS },
    });
    const accPost = await http("POST", "/api/jobs", {
      cookie: ops.cookie,
      body: { accountId, vehicleType: "SWB", stops: [] },
    });
    assert(
      "ACCOUNTS POST /api/jobs → 403",
      accPost.status === 403,
      accPost.text.slice(0, 120),
    );
  } finally {
    if (jobId) {
      await prisma.jobEditLog.deleteMany({ where: { jobId } }).catch(() => undefined);
      const invLine = await prisma.invoiceLine.findUnique({ where: { jobId } });
      if (invLine) {
        const invoice = await prisma.invoice.findUnique({
          where: { id: invLine.invoiceId },
        });
        await prisma.invoiceLine.delete({ where: { id: invLine.id } }).catch(() => undefined);
        if (invoice) {
          await prisma.invoice.delete({ where: { id: invoice.id } }).catch(() => undefined);
          await prisma.invoiceRun.delete({ where: { id: invoice.invoiceRunId } }).catch(() => undefined);
        }
      }
      await prisma.jobStop.deleteMany({ where: { jobId } }).catch(() => undefined);
      await prisma.job.deleteMany({ where: { id: jobId } }).catch(() => undefined);
    }
    for (const fn of cleanup.reverse()) {
      await fn();
    }
    await new Promise((r) => setTimeout(r, 2000));
  }

  console.log(
    failed === 0
      ? "\nAll phase1 enforcement HTTP checks passed."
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
