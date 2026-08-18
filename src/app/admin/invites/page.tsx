import { redirect } from "next/navigation";
import { Role } from "@prisma/client";
import { getSessionUser } from "@/lib/auth/session";
import InviteForm from "./InviteForm";

export const dynamic = "force-dynamic";

export default async function InvitesAdminPage() {
  const session = await getSessionUser();
  if (!session) {
    redirect("/login");
  }
  if (session.role !== Role.ADMIN) {
    redirect("/login");
  }

  return (
    <main className="mx-auto max-w-lg px-4 py-12">
      <h1 className="text-2xl font-semibold text-zinc-900">Invite user</h1>
      <p className="mt-2 text-sm text-zinc-600">
        Admin-only. The invitee chooses their own password. Signed in as{" "}
        {session.email} ({session.role}).
      </p>
      <div className="mt-8">
        <InviteForm />
      </div>
    </main>
  );
}
