import { NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { withRoleGuard } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { serializeUser } from "@/lib/jobs/serialize";

export const dynamic = "force-dynamic";

export const GET = withRoleGuard([Role.ADMIN], async () => {
  const users = await prisma.user.findMany({ orderBy: { email: "asc" } });
  return NextResponse.json({ users: users.map(serializeUser) });
});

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
    return NextResponse.json({ error: "Invalid role" }, { status: 400 });
  }

  const user = await prisma.user.create({
    data: { name, email, role: roleRaw as Role },
  });

  return NextResponse.json({ user: serializeUser(user) }, { status: 201 });
});
