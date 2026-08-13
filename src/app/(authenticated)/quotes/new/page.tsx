import { Role } from "@prisma/client";
import { PageHeader } from "@/components/PageHeader";
import { requirePageRole } from "@/lib/auth/page-guards";
import { prisma } from "@/lib/prisma";
import { QuoteForm } from "../QuoteForm";

export const dynamic = "force-dynamic";

export default async function NewQuotePage() {
  await requirePageRole(Role.OPS, Role.ADMIN);

  const accounts = await prisma.account.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true, pricingTier: true },
  });

  return (
    <>
      <PageHeader
        title="New quote"
        description="Price a job before converting. Engine total uses the Phase 2 stub until real rates land."
      />
      <QuoteForm accounts={accounts} />
    </>
  );
}
