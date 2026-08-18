/**
 * Step 1 sign-off — live HTTP evidence capture.
 * Run: npx tsx --env-file=.env scripts/step1-signoff-evidence.ts
 *
 * Outputs curl-like request/response pairs for:
 *   - Enforcement rules 2(a), 2(b), 2(c)
 *   - Master DB matrix (6 resources × anon/ops/admin)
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
const prefix = `signoff-${Date.now().toString(36)}`;

const MASTER_DB_RESOURCES = [
  { name: "users", list: "/api/master-db/users", write: "/api/master-db/users" },
  { name: "jobs", list: "/api/master-db/jobs", write: "/api/master-db/jobs" },
  {
    name: "job-stops",
    list: "/api/master-db/job-stops",
    write: "/api/master-db/job-stops",
  },
  {
    name: "accounts",
    list: "/api/master-db/accounts",
    write: "/api/master-db/accounts",
  },
  {
    name: "pricing-rules",
    list: "/api/master-db/pricing-rules",
    write: "/api/master-db/pricing-rules",
  },
  {
    name: "invoice-lines",
    list: "/api/master-db/invoice-lines",
    write: "/api/master-db/invoice-lines",
  },
] as const;

const cleanup: Array<() => Promise<void>> = [];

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
  return { status: res.status, text };
}

function printEvidence(
  label: string,
  method: string,
  path: string,
  body: unknown | undefined,
  result: { status: number; text: string },
  authed: boolean,
) {
  console.log(`\n### ${label}`);
  const bodyFlag =
    body !== undefined
      ? ` -H 'Content-Type: application/json' -d '${JSON.stringify(body)}'`
      : "";
  const cookieFlag = authed ? " -H 'Cookie: <session>'" : "";
  console.log(
    `\`\`\`bash\ncurl -i -X ${method} ${BASE}${path}${cookieFlag}${bodyFlag}\n\`\`\``,
  );
  console.log(`\`\`\`\nHTTP ${result.status}\n${result.text.slice(0, 500)}\n\`\`\``);
}

async function ensureUser(opts: {
  tag: string;
  role: Role;
}): Promise<{ email: string; password: string; cookie: string; prismaId: string }> {
  const email = `${prefix}-${opts.tag}@example.invalid`;
  const password = `Signoff_${randomBytes(16).toString("base64url")}!`;
  let authUserId: string;
  const existing = await findNeonAuthUserByEmail(email);
  if ("error" in existing) throw new Error(existing.error);
  if (existing.exists) {
    authUserId = existing.userId;
  } else {
    const created = await createNeonAuthUser({
      email,
      name: `Signoff ${opts.tag}`,
      password,
    });
    if ("error" in created) throw new Error(created.error);
    authUserId = created.userId;
  }

  const user = await prisma.user.upsert({
    where: { email },
    create: {
      email,
      name: `Signoff ${opts.tag}`,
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
  console.log("# Step 1 Sign-off Live HTTP Evidence");
  console.log(`Base: ${BASE} | Run: ${new Date().toISOString()}\n`);

  const admin = await ensureUser({ tag: "admin", role: Role.ADMIN });
  const ops = await ensureUser({ tag: "ops", role: Role.OPS });

  // --- Master DB matrix ---
  console.log("\n## 3. Master DB coverage matrix\n");
  console.log("| Resource | Anon | OPS | ADMIN |");
  console.log("|----------|------|-----|-------|");

  for (const res of MASTER_DB_RESOURCES) {
    const method = res.name === "invoice-lines" ? "POST" : "GET";
    const body =
      res.name === "invoice-lines" ? { jobId: "nonexistent-probe" } : undefined;
    const anon = await http(method, res.list, { body });
    const opsRes = await http(method, res.list, { cookie: ops.cookie, body });
    const adminRes = await http(method, res.list, {
      cookie: admin.cookie,
      body,
    });
    console.log(
      `| ${res.name} (${method}) | ${anon.status} | ${opsRes.status} | ${adminRes.status} |`,
    );
    if (res.name === "users") {
      printEvidence(
        "Master DB users — anon → 401",
        "GET",
        res.list,
        undefined,
        anon,
        false,
      );
      printEvidence(
        "Master DB users — OPS → 403",
        "GET",
        res.list,
        undefined,
        opsRes,
        true,
      );
      printEvidence(
        "Master DB users — ADMIN → 200",
        "GET",
        res.list,
        undefined,
        adminRes,
        true,
      );
    }
  }

  // --- Enforcement setup: real job flow ---
  console.log("\n## 2. Enforcement rules 2(a)/(b)/(c)\n");

  const accRes = await http("POST", "/api/master-db/accounts", {
    cookie: admin.cookie,
    body: {
      name: `${prefix}-acct`,
      billingEmail: `${prefix}-bill@example.invalid`,
      address: "1 Test Lane",
      pricingTier: "NEW",
    },
  });
  const accountId = JSON.parse(accRes.text).account?.id as string;

  const jobRes = await http("POST", "/api/jobs", {
    cookie: ops.cookie,
    body: {
      accountId,
      vehicleType: "SWB",
      quote: "250.00",
      stops: [
        { sequenceOrder: 1, type: "COLLECTION", address: "Collect A" },
        { sequenceOrder: 2, type: "DELIVERY", address: "Deliver B" },
      ],
    },
  });
  const jobId = JSON.parse(jobRes.text).job?.id as string;
  console.log(`Setup: created job ${jobId} via OPS POST /api/jobs → ${jobRes.status}`);

  // Set DELIVERED via DB (Phase 1 has no UI/API status transition to DELIVERED)
  await prisma.job.update({
    where: { id: jobId },
    data: { status: JobStatus.DELIVERED },
  });
  console.log(
    "Note: DELIVERED set via prisma (Phase 1 has no product flow to reach DELIVERED without fixture/DB update)",
  );

  // 2(a) PATCH without note
  const noNote = await http("PATCH", `/api/jobs/${jobId}`, {
    cookie: ops.cookie,
    body: { vehicleType: "LWB" },
  });
  printEvidence(
    "2(a) OPS PATCH DELIVERED job without note → 400",
    "PATCH",
    `/api/jobs/${jobId}`,
    { vehicleType: "LWB" },
    noNote,
    true,
  );

  // Create InvoiceLine (requires DELIVERED + quote)
  const invRes = await http("POST", "/api/master-db/invoice-lines", {
    cookie: admin.cookie,
    body: { jobId },
  });
  console.log(`Setup: InvoiceLine created → ${invRes.status}`);

  // 2(b) OPS quote edit on invoiced job
  const quoteEdit = await http("PATCH", `/api/jobs/${jobId}`, {
    cookie: ops.cookie,
    body: { note: "Ops tries quote", quote: "999.00" },
  });
  printEvidence(
    "2(b) OPS PATCH quote on invoiced job → 403",
    "PATCH",
    `/api/jobs/${jobId}`,
    { note: "Ops tries quote", quote: "999.00" },
    quoteEdit,
    true,
  );

  // 2(c) OPS any edit on invoiced job (non-quote field)
  const anyEdit = await http("PATCH", `/api/jobs/${jobId}`, {
    cookie: ops.cookie,
    body: { note: "Ops tries vehicle", vehicleType: "XLWB" },
  });
  printEvidence(
    "2(c) OPS PATCH any field on invoiced job → 403",
    "PATCH",
    `/api/jobs/${jobId}`,
    { note: "Ops tries vehicle", vehicleType: "XLWB" },
    anyEdit,
    true,
  );

  // Cleanup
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
  await prisma.account.deleteMany({ where: { id: accountId } }).catch(() => undefined);
  for (const fn of cleanup.reverse()) await fn();

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect().catch(() => undefined);
  process.exit(1);
});
