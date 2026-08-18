import { createHash } from "crypto";
import { headers } from "next/headers";

/**
 * Device fingerprint = SHA-256(normalizeIp(ip) + "|" + normalizeUa(userAgent))
 * See Pass 1 design: IP alone is weak; IP+UA is the chosen Phase 1 tradeoff.
 */
export function normalizeIp(ip: string | null | undefined): string {
  if (!ip) return "unknown";
  const first = ip.split(",")[0]?.trim() ?? "unknown";
  // strip IPv6 zone / brackets noise
  return first.replace(/^\[|\]$/g, "");
}

export function normalizeUa(ua: string | null | undefined): string {
  return (ua ?? "").trim().slice(0, 512);
}

export function deviceFingerprint(ip: string, userAgent: string): string {
  const material = `${normalizeIp(ip)}|${normalizeUa(userAgent)}`;
  return createHash("sha256").update(material).digest("hex");
}

export async function getRequestDeviceContext(): Promise<{
  ip: string;
  userAgent: string;
  fingerprint: string;
  label: string;
}> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  const realIp = h.get("x-real-ip");
  const ip = normalizeIp(forwarded ?? realIp ?? "unknown");
  const userAgent = normalizeUa(h.get("user-agent"));
  const fingerprint = deviceFingerprint(ip, userAgent);
  const label = userAgent.slice(0, 120) || null;

  return {
    ip,
    userAgent,
    fingerprint,
    label: label ?? "unknown",
  };
}
