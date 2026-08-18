/**
 * List Neon Auth users and delete leftover invite-collision / test probes.
 *
 * Never deletes the current NEON_AUTH_ADMIN_EMAIL service account.
 *
 * Run: npx tsx --env-file=.env scripts/cleanup-neon-probe-users.ts
 * Dry-run (default): lists only. Pass --delete to remove matching probes.
 */
import {
  listNeonAuthUsers,
  removeNeonAuthUser,
} from "../src/lib/auth/neon-admin";

const PROTECTED_EMAILS = new Set(
  [
    process.env.NEON_AUTH_ADMIN_EMAIL?.trim().toLowerCase(),
    "bipin@samedayscourier.com",
  ].filter(Boolean) as string[],
);

function isProbeEmail(email: string): boolean {
  const e = email.toLowerCase();
  if (PROTECTED_EMAILS.has(e)) return false;
  return (
    e.includes("invite-collision-probe-") ||
    e.endsWith("@example.invalid") ||
    (e.includes("probe-") && e.includes("@example.")) ||
    /^test[-+.].*@(example\.(com|invalid)|samedayscourier\.test)$/.test(e)
  );
}

async function main() {
  const doDelete = process.argv.includes("--delete");
  const listed = await listNeonAuthUsers({ limit: 100 });
  if ("error" in listed) {
    console.error("LIST FAILED:", listed.error);
    process.exit(1);
  }

  console.log("\nAll Neon Auth users:");
  for (const u of listed.users) {
    const mark = isProbeEmail(u.email)
      ? " [PROBE]"
      : PROTECTED_EMAILS.has(u.email.toLowerCase())
        ? " [PROTECTED]"
        : "";
    console.log(`  - ${u.email} (id=${u.id}, role=${u.role ?? "?"})${mark}`);
  }

  const probes = listed.users.filter((u) => isProbeEmail(u.email));
  if (probes.length === 0) {
    console.log("\nNo probe/test users matched.");
    return;
  }

  console.log(`\nMatched ${probes.length} probe/test user(s):`);
  for (const u of probes) {
    console.log(`  - ${u.email}`);
  }

  if (!doDelete) {
    console.log("\nDry-run only. Re-run with --delete to remove them.");
    return;
  }

  const deleted: string[] = [];
  const failed: Array<{ email: string; error: string }> = [];
  for (let i = 0; i < probes.length; i++) {
    const u = probes[i]!;
    // Neon rate-limits rapid service-account signIn cycles (each remove is a new session).
    if (i > 0) {
      await new Promise((r) => setTimeout(r, 2500));
    }
    const result = await removeNeonAuthUser(u.id);
    if ("error" in result) {
      failed.push({ email: u.email, error: result.error });
      console.error(`FAIL delete ${u.email}: ${result.error}`);
    } else {
      deleted.push(u.email);
      console.log(`DELETED ${u.email}`);
    }
  }

  console.log("\n--- Summary ---");
  console.log("Deleted:", deleted.length ? deleted.join(", ") : "(none)");
  if (failed.length) {
    console.log(
      "Failed:",
      failed.map((f) => `${f.email} (${f.error})`).join("; "),
    );
  }

  const after = await listNeonAuthUsers({ limit: 100 });
  if ("error" in after) {
    console.error("Re-list failed:", after.error);
  } else {
    console.log("\nRemaining users:");
    for (const u of after.users) {
      console.log(`  - ${u.email}`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
