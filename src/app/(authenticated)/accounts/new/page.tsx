import { PageHeader } from "@/components/PageHeader";
import { requirePageRole } from "@/lib/auth/page-guards";
import { Role } from "@prisma/client";
import AccountForm from "./AccountForm";

export const dynamic = "force-dynamic";

export default async function NewAccountPage() {
  await requirePageRole(Role.OPS, Role.ADMIN);

  return (
    <>
      <PageHeader
        title="New account"
        description="Minimal account record — name, address, and pricing tier only."
      />
      <AccountForm />
    </>
  );
}
