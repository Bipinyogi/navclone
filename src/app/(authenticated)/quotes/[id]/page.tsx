import { Role } from "@prisma/client";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/PageHeader";
import { requirePageRole } from "@/lib/auth/page-guards";
import { prisma } from "@/lib/prisma";
import { QuoteForm } from "../QuoteForm";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ id: string }> };

export default async function QuoteDetailPage({ params }: PageProps) {
  const session = await requirePageRole(Role.OPS, Role.ACCOUNTS, Role.ADMIN);
  const { id } = await params;

  const quote = await prisma.quote.findUnique({ where: { id } });
  if (!quote) notFound();

  const accounts = await prisma.account.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true, pricingTier: true },
  });

  const canEdit = session.role === Role.OPS || session.role === Role.ADMIN;

  return (
    <>
      <PageHeader
        title={`Quote ${quote.id.slice(0, 8)}…`}
        description={
          canEdit
            ? "Override, recalculate, or convert to a job."
            : "Read-only — Accounts cannot edit quotes."
        }
      />
      {canEdit ? (
        <QuoteForm
          accounts={accounts}
          initial={{
            id: quote.id,
            accountId: quote.accountId,
            vehicleType: quote.vehicleType,
            collectionPostcode: quote.collectionPostcode,
            deliveryPostcode: quote.deliveryPostcode,
            collectionAddress: quote.collectionAddress,
            deliveryAddress: quote.deliveryAddress,
            engineTotal: quote.engineTotal.toString(),
            total: quote.total.toString(),
            isManualOverride: quote.isManualOverride,
            overrideReason: quote.overrideReason,
            convertedJobId: quote.convertedJobId,
          }}
        />
      ) : (
        <dl className="grid max-w-xl gap-3 text-sm">
          <div>
            <dt className="text-[var(--color-text-subtle)]">Engine total</dt>
            <dd className="font-medium">£{quote.engineTotal.toString()}</dd>
          </div>
          <div>
            <dt className="text-[var(--color-text-subtle)]">Quoted total</dt>
            <dd className="font-medium">£{quote.total.toString()}</dd>
          </div>
          {quote.isManualOverride ? (
            <div>
              <dt className="text-[var(--color-text-subtle)]">Override reason</dt>
              <dd>{quote.overrideReason}</dd>
            </div>
          ) : null}
        </dl>
      )}
    </>
  );
}
