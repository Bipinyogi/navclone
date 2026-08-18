import { prisma } from "@/lib/prisma";
import { hashInviteToken } from "@/lib/auth/pending-login";
import InviteAcceptForm from "./InviteAcceptForm";

export const dynamic = "force-dynamic";

export default async function InvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const tokenHash = hashInviteToken(token);
  const invite = await prisma.inviteToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!invite || invite.usedAt || invite.expiresAt < new Date()) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-50 px-4">
        <p className="text-sm text-zinc-700">
          This invite link is invalid or has expired. Ask an Admin to send a new one.
        </p>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 py-12">
      <InviteAcceptForm name={invite.user.name} email={invite.user.email} />
    </main>
  );
}
