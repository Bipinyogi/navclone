import { NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { withRoleGuard } from "@/lib/auth/guards";
import {
  generateInviteToken,
  hashInviteToken,
} from "@/lib/auth/pending-login";
import { sendInviteEmail } from "@/lib/email/sendInvite";
import { findNeonAuthUserByEmail } from "@/lib/auth/neon-admin";
import { gateInviteCreateNeonLookup } from "@/lib/auth/invite-gates";

export const dynamic = "force-dynamic";

/**
 * Admin-only invite create (Pass 2 checkpoint — see docs/pass2-guard-pattern.md).
 * Server-enforced via withRoleGuard: OPS/ACCOUNTS get 403 even if the UI is bypassed.
 */
export const POST = withRoleGuard([Role.ADMIN], async (request) => {
  let body: { name?: string; email?: string; role?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const name = String(body.name ?? "").trim();
  const email = String(body.email ?? "").trim().toLowerCase();
  const roleRaw = String(body.role ?? "OPS").toUpperCase();

  if (!name || !email) {
    return NextResponse.json(
      { error: "name and email are required" },
      { status: 400 },
    );
  }

  if (!Object.values(Role).includes(roleRaw as Role)) {
    return NextResponse.json(
      { error: "role must be OPS, ACCOUNTS, or ADMIN" },
      { status: 400 },
    );
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing?.authUserId) {
    return NextResponse.json(
      { error: "User already has an active auth account" },
      { status: 409 },
    );
  }

  // Also refuse if Neon Auth already has this email (orphan / attacker pre-registration).
  const neonLookup = await findNeonAuthUserByEmail(email);
  const neonGate = gateInviteCreateNeonLookup(neonLookup);
  if (!neonGate.ok) {
    return NextResponse.json(
      {
        error: neonGate.error,
        ...(neonGate.neonAuthUserId
          ? { neonAuthUserId: neonGate.neonAuthUserId }
          : {}),
      },
      { status: neonGate.status },
    );
  }

  const user =
    existing ??
    (await prisma.user.create({
      data: {
        name,
        email,
        role: roleRaw as Role,
      },
    }));

  if (existing && (existing.name !== name || existing.role !== roleRaw)) {
    await prisma.user.update({
      where: { id: existing.id },
      data: { name, role: roleRaw as Role },
    });
  }

  // Invalidate prior unused invites for this user
  await prisma.inviteToken.deleteMany({
    where: { userId: user.id, usedAt: null },
  });

  const token = generateInviteToken();
  const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);

  await prisma.inviteToken.create({
    data: {
      userId: user.id,
      tokenHash: hashInviteToken(token),
      expiresAt,
    },
  });

  const base = process.env.APP_BASE_URL ?? "http://localhost:3000";
  const inviteUrl = `${base.replace(/\/$/, "")}/invite/${token}`;

  const delivery = await sendInviteEmail({
    to: email,
    name,
    inviteUrl,
  });

  return NextResponse.json({
    userId: user.id,
    email,
    role: roleRaw,
    expiresAt: expiresAt.toISOString(),
    inviteUrl,
    emailDelivered: delivery.delivered,
    emailProvider: delivery.provider,
    note:
      delivery.provider === "none"
        ? "Copy inviteUrl and send it to the user. Set RESEND_API_KEY for automatic email. Neon shared SMTP is only for Auth OTP."
        : undefined,
  });
});
