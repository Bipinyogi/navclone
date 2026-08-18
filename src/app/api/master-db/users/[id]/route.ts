import { NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { withRoleGuard } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { serializeUser } from "@/lib/jobs/serialize";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  return withRoleGuard([Role.ADMIN], async () => {
    const { id } = await context.params;
    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    return NextResponse.json({ user: serializeUser(user) });
  })(request);
}

export async function PATCH(request: Request, context: RouteContext) {
  return withRoleGuard([Role.ADMIN], async (req) => {
    const { id } = await context.params;
    let body: { name?: string; email?: string; role?: string };
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const data: { name?: string; email?: string; role?: Role } = {};
    if (body.name !== undefined) data.name = String(body.name).trim();
    if (body.email !== undefined) {
      data.email = String(body.email).trim().toLowerCase();
    }
    if (body.role !== undefined) {
      const role = String(body.role).toUpperCase();
      if (!Object.values(Role).includes(role as Role)) {
        return NextResponse.json({ error: "Invalid role" }, { status: 400 });
      }
      data.role = role as Role;
    }

    const user = await prisma.user.update({ where: { id }, data });
    return NextResponse.json({ user: serializeUser(user) });
  })(request);
}

export async function DELETE(request: Request, context: RouteContext) {
  return withRoleGuard([Role.ADMIN], async () => {
    const { id } = await context.params;
    await prisma.user.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  })(request);
}
