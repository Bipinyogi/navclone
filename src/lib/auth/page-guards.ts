import { redirect } from "next/navigation";
import type { Role } from "@prisma/client";
import { getSessionUser, type SessionUser } from "@/lib/auth/session";

export async function requirePageSession(): Promise<SessionUser> {
  const session = await getSessionUser();
  if (!session) {
    redirect("/login");
  }
  return session;
}

export async function requirePageRole(
  ...allowed: Role[]
): Promise<SessionUser> {
  const session = await requirePageSession();
  if (!allowed.includes(session.role)) {
    redirect("/dashboard?denied=1");
  }
  return session;
}
