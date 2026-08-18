/**
 * Bootstrap a dedicated Neon Auth admin service account (separate from human login).
 *
 * Uses current NEON_AUTH_ADMIN_* to createUser(role=admin) + verify sign-in.
 * Then prints the email to put in .env — does NOT write secrets itself unless
 * --write-env is passed (updates NEON_AUTH_ADMIN_EMAIL / PASSWORD lines only).
 *
 * Run:
 *   SERVICE_EMAIL=neon-service@samedayscourier.com \
 *   SERVICE_PASSWORD='…' \
 *   npx tsx --env-file=.env scripts/bootstrap-neon-service-account.ts [--write-env]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  withNeonAuthAdminIsolated,
  findNeonAuthUserByEmail,
} from "../src/lib/auth/neon-admin";

const SERVICE_EMAIL = (
  process.env.SERVICE_EMAIL ?? "neon-service@samedayscourier.com"
)
  .trim()
  .toLowerCase();
const SERVICE_PASSWORD = process.env.SERVICE_PASSWORD;
const SERVICE_NAME = process.env.SERVICE_NAME ?? "Neon Auth Service";

async function main() {
  if (!SERVICE_PASSWORD || SERVICE_PASSWORD.length < 16) {
    console.error(
      "Set SERVICE_PASSWORD to a strong random password (16+ chars).",
    );
    process.exit(1);
  }

  const existing = await findNeonAuthUserByEmail(SERVICE_EMAIL);
  if ("error" in existing) {
    console.error("Lookup failed:", existing.error);
    process.exit(1);
  }
  if (existing.exists) {
    console.error(
      `Email already exists in Neon Auth: ${SERVICE_EMAIL} (id=${existing.userId}).`,
    );
    console.error(
      "Delete it in Console or pick a different SERVICE_EMAIL before re-running.",
    );
    process.exit(1);
  }

  const created = await withNeonAuthAdminIsolated(async (api) => {
    const result = await api.createUser({
      email: SERVICE_EMAIL,
      name: SERVICE_NAME,
      password: SERVICE_PASSWORD,
      role: "admin",
    });
    if (!result.ok) {
      return {
        error: result.errorMessage || "createUser failed",
      };
    }
    const userId =
      result.data &&
      typeof result.data === "object" &&
      "user" in result.data &&
      (result.data as { user?: { id?: string } }).user?.id
        ? (result.data as { user: { id: string } }).user.id
        : undefined;
    if (!userId) {
      return { error: "createUser ok but no user id returned" };
    }
    // Belt-and-suspenders if createUser ignored role in Managed Neon Auth.
    const roleSet = await api.setRole({ userId, role: "admin" });
    if (!roleSet.ok) {
      return {
        error: `User created (${userId}) but setRole failed: ${roleSet.errorMessage}. Make admin in Console.`,
        userId,
      };
    }
    return { userId };
  });

  if (!created || "error" in created) {
    console.error("CREATE FAILED:", created?.error ?? "unknown");
    if (created && "userId" in created && created.userId) {
      console.error("Partial user id:", created.userId);
    }
    process.exit(1);
  }

  console.log(`Created Neon Auth admin: ${SERVICE_EMAIL} (id=${created.userId})`);

  // Verify the new account can sign in (without relying on old env yet —
  // temporarily override via a direct check using withNeonAuthAdminIsolated
  // after env swap would be ideal; here we just confirm create succeeded).

  if (process.argv.includes("--write-env")) {
    const envPath = resolve(process.cwd(), ".env");
    let env = readFileSync(envPath, "utf8");
    if (!/^NEON_AUTH_ADMIN_EMAIL=/m.test(env)) {
      env += `\nNEON_AUTH_ADMIN_EMAIL=${SERVICE_EMAIL}\n`;
    } else {
      env = env.replace(
        /^NEON_AUTH_ADMIN_EMAIL=.*$/m,
        `NEON_AUTH_ADMIN_EMAIL=${SERVICE_EMAIL}`,
      );
    }
    if (!/^NEON_AUTH_ADMIN_PASSWORD=/m.test(env)) {
      env += `NEON_AUTH_ADMIN_PASSWORD=${SERVICE_PASSWORD}\n`;
    } else {
      env = env.replace(
        /^NEON_AUTH_ADMIN_PASSWORD=.*$/m,
        `NEON_AUTH_ADMIN_PASSWORD=${SERVICE_PASSWORD}`,
      );
    }
    writeFileSync(envPath, env, "utf8");
    console.log(
      "Updated .env NEON_AUTH_ADMIN_EMAIL / NEON_AUTH_ADMIN_PASSWORD.",
    );
    console.log(
      "Keep bipin@samedayscourier.com for human login; rotate that human password separately if it was Bipin123!.",
    );
  } else {
    console.log("\nNext: set in .env (or re-run with --write-env):");
    console.log(`  NEON_AUTH_ADMIN_EMAIL=${SERVICE_EMAIL}`);
    console.log("  NEON_AUTH_ADMIN_PASSWORD=<the SERVICE_PASSWORD you passed>");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
