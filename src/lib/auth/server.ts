import { createNeonAuth } from "@neondatabase/auth/next/server";

if (!process.env.NEON_AUTH_BASE_URL) {
  console.warn(
    "[auth] NEON_AUTH_BASE_URL is not set — copy Auth URL from Neon Console → Auth → Configuration",
  );
}

if (!process.env.NEON_AUTH_COOKIE_SECRET) {
  console.warn(
    "[auth] NEON_AUTH_COOKIE_SECRET is not set — generate with: openssl rand -base64 32",
  );
}

export const auth = createNeonAuth({
  baseUrl: (process.env.NEON_AUTH_BASE_URL ?? "").trim(),
  cookies: {
    secret:
      process.env.NEON_AUTH_COOKIE_SECRET ??
      "dev-only-insecure-secret-replace-me!!",
  },
});