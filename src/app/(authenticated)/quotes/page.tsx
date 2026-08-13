import Link from "next/link";
import { Role } from "@prisma/client";
import { PageHeader } from "@/components/PageHeader";
import { requirePageSession } from "@/lib/auth/page-guards";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

function formatMoney(value: { toString(): string } | null) {
  if (value == null) return "—";
  return `£${Number(value.toString()).toFixed(2)}`;
}

export default async function QuotesPage() {
  const session = await requirePageSession();
  const canCreate = session.role === Role.OPS || session.role === Role.ADMIN;

  const quotes = await prisma.quote.findMany({
    orderBy: { createdAt: "desc" },
    take: 50,
    include: { account: { select: { name: true } } },
  });

  return (
    <>
      <PageHeader
        title="Quotes"
        description="Pre-job pricing. Convert a quote to create a job with engine snapshot."
        action={
          canCreate ? (
            <Link
              href="/quotes/new"
              className="inline-flex min-h-11 items-center justify-center rounded-md bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-[var(--color-primary-fg)]"
            >
              New quote
            </Link>
          ) : undefined
        }
      />

      {quotes.length === 0 ? (
        <div className="mt-8 border border-dashed border-[var(--color-border)] bg-[var(--color-surface)] px-6 py-12 text-center">
          <p className="font-display text-lg font-medium">No quotes yet</p>
          {canCreate ? (
            <Link
              href="/quotes/new"
              className="mt-4 inline-flex min-h-11 items-center justify-center rounded-md bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-[var(--color-primary-fg)]"
            >
              New quote
            </Link>
          ) : null}
        </div>
      ) : (
        <div className="mt-6 overflow-x-auto border border-[var(--color-border)] bg-[var(--color-surface)]">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Account</th>
                <th scope="col">Vehicle</th>
                <th scope="col" className="num">
                  Engine
                </th>
                <th scope="col" className="num">
                  Total
                </th>
                <th scope="col">Override</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {quotes.map((q) => (
                <tr key={q.id}>
                  <td>
                    <Link
                      href={`/quotes/${q.id}`}
                      className="font-medium underline-offset-2 hover:underline"
                    >
                      {q.account.name}
                    </Link>
                  </td>
                  <td>{q.vehicleType}</td>
                  <td className="num">{formatMoney(q.engineTotal)}</td>
                  <td className="num">{formatMoney(q.total)}</td>
                  <td>{q.isManualOverride ? "Yes" : "—"}</td>
                  <td>
                    {q.convertedJobId ? (
                      <Link
                        href={`/jobs/${q.convertedJobId}`}
                        className="underline-offset-2 hover:underline"
                      >
                        Converted
                      </Link>
                    ) : (
                      "Open"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
