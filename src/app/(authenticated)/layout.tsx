import { AppShell } from "@/components/AppShell";
import { requirePageSession } from "@/lib/auth/page-guards";

export const dynamic = "force-dynamic";

export default async function AuthenticatedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requirePageSession();

  return <AppShell session={session}>{children}</AppShell>;
}
