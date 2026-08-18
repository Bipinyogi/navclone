/**
 * Ops: set a Neon Auth user's password via service account admin API.
 *
 * Usage:
 *   EMAIL=bipin@samedayscourier.com NEW_PASSWORD='...' \
 *     npx tsx --env-file=.env scripts/set-user-password.ts
 *
 * Requires NEON_AUTH_ADMIN_EMAIL / NEON_AUTH_ADMIN_PASSWORD in .env.
 * Do not commit passwords.
 */
import {
  findNeonAuthUserByEmail,
  setNeonAuthUserPassword,
} from "../src/lib/auth/neon-admin";

async function main(): Promise<void> {
  const email = process.env.EMAIL?.trim().toLowerCase();
  const newPassword = process.env.NEW_PASSWORD;

  if (!email || !newPassword) {
    console.error(
      "Usage: EMAIL=... NEW_PASSWORD=... npx tsx --env-file=.env scripts/set-user-password.ts",
    );
    process.exit(1);
  }

  if (newPassword.length < 8) {
    console.error("NEW_PASSWORD must be at least 8 characters.");
    process.exit(1);
  }

  const lookup = await findNeonAuthUserByEmail(email);
  if ("error" in lookup) {
    console.error("Lookup failed:", lookup.error);
    process.exit(1);
  }
  if (!lookup.exists) {
    console.error(`No Neon Auth user for ${email}`);
    process.exit(1);
  }

  const result = await setNeonAuthUserPassword({ email, newPassword });
  if ("error" in result) {
    console.error("Set password failed:", result.error);
    process.exit(1);
  }

  console.log(`OK  Password updated for ${email} (Neon user ${lookup.userId})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
