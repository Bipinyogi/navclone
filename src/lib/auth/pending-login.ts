import { createHash, randomBytes } from "crypto";
import { cookies } from "next/headers";

const PENDING_COOKIE = "sdc_pending_login";
const MAX_AGE_SEC = 60 * 10; // 10 minutes

export type PendingLogin = {
  email: string;
  userId: string;
  fingerprint: string;
  ip: string;
  label: string;
  createdAt: number;
};

function signPayload(json: string): string {
  const secret = process.env.NEON_AUTH_COOKIE_SECRET ?? "dev-only-insecure";
  const sig = createHash("sha256").update(`${json}.${secret}`).digest("hex");
  return `${Buffer.from(json, "utf8").toString("base64url")}.${sig}`;
}

function verifyPayload(raw: string): PendingLogin | null {
  const [b64, sig] = raw.split(".");
  if (!b64 || !sig) return null;
  const json = Buffer.from(b64, "base64url").toString("utf8");
  const expected = createHash("sha256")
    .update(`${json}.${process.env.NEON_AUTH_COOKIE_SECRET ?? "dev-only-insecure"}`)
    .digest("hex");
  if (sig !== expected) return null;
  try {
    const data = JSON.parse(json) as PendingLogin;
    if (Date.now() - data.createdAt > MAX_AGE_SEC * 1000) return null;
    return data;
  } catch {
    return null;
  }
}

export async function setPendingLogin(data: Omit<PendingLogin, "createdAt">) {
  const jar = await cookies();
  const payload: PendingLogin = { ...data, createdAt: Date.now() };
  jar.set(PENDING_COOKIE, signPayload(JSON.stringify(payload)), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SEC,
  });
}

export async function getPendingLogin(): Promise<PendingLogin | null> {
  const jar = await cookies();
  const raw = jar.get(PENDING_COOKIE)?.value;
  if (!raw) return null;
  return verifyPayload(raw);
}

export async function clearPendingLogin() {
  const jar = await cookies();
  jar.delete(PENDING_COOKIE);
}

export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function generateInviteToken(): string {
  return randomBytes(32).toString("base64url");
}
