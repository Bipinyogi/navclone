/**
 * Shared HTTP test authentication for scripts hitting localhost:3000.
 *
 * Uses Neon Auth proxy at POST /api/auth/sign-in/email (NOT the login server
 * action — direct API sign-in bypasses device-OTP step-up, which is correct
 * for headless API tests).
 */
import { randomBytes } from "node:crypto";
import type { Role } from "@prisma/client";
import { prisma } from "../../src/lib/prisma";
import {
  createNeonAuthUser,
  removeNeonAuthUser,
  findNeonAuthUserByEmail,
} from "../../src/lib/auth/neon-admin";

export const BASE = (process.env.APP_BASE_URL ?? "http://localhost:3000").replace(
  /\/$/,
  "",
);
export const ORIGIN = BASE;

export function parseSetCookie(headers: Headers): string[] {
  const h = headers as Headers & { getSetCookie?: () => string[] };
  if (typeof h.getSetCookie === "function") return h.getSetCookie();
  const single = headers.get("set-cookie");
  return single ? [single] : [];
}

export function cookieJarFromSetCookie(setCookies: string[]): Map<string, string> {
  const jar = new Map<string, string>();
  for (const header of setCookies) {
    const first = header.split(";")[0]?.trim();
    if (!first) continue;
    const eq = first.indexOf("=");
    if (eq <= 0) continue;
    const expired =
      /;\s*Max-Age=0\b/i.test(header) ||
      /;\s*Expires=[^;]*1970/i.test(header);
    const name = first.slice(0, eq).trim();
    const value = first.slice(eq + 1).trim();
    if (expired || value === "" || value.toLowerCase() === "deleted") {
      jar.delete(name);
    } else {
      jar.set(name, value);
    }
  }
  return jar;
}

export function cookieHeader(jar: Map<string, string>): string {
  return [...jar.entries()].map(([n, v]) => `${n}=${v}`).join("; ");
}

export async function waitForServer(timeoutMs = 30_000): Promise<boolean> {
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

/**
 * Sign in via Neon Auth proxy. Returns session cookie header value.
 * Endpoint: POST /api/auth/sign-in/email → 200 + Set-Cookie on success.
 */
export async function signInViaAuthProxy(
  email: string,
  password: string,
): Promise<{ ok: true; cookie: string } | { ok: false; detail: string }> {
  let lastDetail = "sign-in failed";
  for (let attempt = 0; attempt < 5; attempt++) {
    if (attempt > 0) {
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
    const res = await fetch(`${BASE}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGIN },
      body: JSON.stringify({ email, password }),
      redirect: "manual",
    });
    const jar = cookieJarFromSetCookie(parseSetCookie(res.headers));
    const text = await res.text();
    if (res.status === 429) {
      lastDetail = `HTTP 429 rate limited (attempt ${attempt + 1})`;
      continue;
    }
    if (!res.ok) {
      return {
        ok: false,
        detail: `POST /api/auth/sign-in/email → ${res.status}: ${text.slice(0, 200)}`,
      };
    }
    if (jar.size === 0) {
      return {
        ok: false,
        detail: `sign-in ok but no Set-Cookie (body: ${text.slice(0, 120)})`,
      };
    }
    return { ok: true, cookie: cookieHeader(jar) };
  }
  return { ok: false, detail: lastDetail };
}

export function disposablePassword(): string {
  return `HttpTest_${randomBytes(18).toString("base64url")}!`;
}

export async function ensureLinkedTestUser(opts: {
  email: string;
  name: string;
  role: Role;
  password: string;
  cleanup: Array<() => Promise<void>>;
}): Promise<{ authUserId: string; prismaId: string; cookie: string }> {
  const existing = await findNeonAuthUserByEmail(opts.email);
  if ("error" in existing) throw new Error(existing.error);

  let authUserId: string;
  if (existing.exists) {
    authUserId = existing.userId;
  } else {
    const created = await createNeonAuthUser({
      email: opts.email,
      name: opts.name,
      password: opts.password,
    });
    if ("error" in created) throw new Error(created.error);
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
    update: { name: opts.name, role: opts.role, authUserId },
  });

  opts.cleanup.push(async () => {
    await prisma.user.deleteMany({ where: { email: opts.email } }).catch(() => undefined);
    await removeNeonAuthUser(authUserId).catch(() => undefined);
  });

  await new Promise((r) => setTimeout(r, 1200));
  const signed = await signInViaAuthProxy(opts.email, opts.password);
  if (!signed.ok) throw new Error(signed.detail);
  return { authUserId, prismaId: user.id, cookie: signed.cookie };
}

export async function httpJson(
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
