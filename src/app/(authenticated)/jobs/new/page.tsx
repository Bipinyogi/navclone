import { Role } from "@prisma/client";
import { PageHeader } from "@/components/PageHeader";
import { requirePageRole } from "@/lib/auth/page-guards";
import { prisma } from "@/lib/prisma";
import JobForm from "./JobForm";

export const dynamic = "force-dynamic";

export default async function NewJobPage() {
  await requirePageRole(Role.OPS, Role.ADMIN);

  const accounts = await prisma.account.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true, pricingTier: true },
  });

  return (
    <>
      <PageHeader
        title="Create job"
        description="Single collection and delivery — multi-drop is not in scope."
      />
      <JobForm accounts={accounts} />
    </>
  );
}
