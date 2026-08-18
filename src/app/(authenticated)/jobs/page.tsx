import Link from "next/link";
import { Role } from "@prisma/client";
import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { Notice } from "@/components/ui/Notice";
import { requirePageSession } from "@/lib/auth/page-guards";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

type JobsPageProps = {
  searchParams: Promise<{ created?: string; accountCreated?: string }>;
};

function formatMoney(value: { toString(): string } | null) {
  if (value == null) return "—";
  return `£${Number(value.toString()).toFixed(2)}`;
}

export default async function JobsPage({ searchParams }: JobsPageProps) {
  const session = await requirePageSession();
  const { created, accountCreated } = await searchParams;
  const canCreate = session.role === Role.OPS || session.role === Role.ADMIN;

  const jobs = await prisma.job.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      account: { select: { name: true } },
      stops: { orderBy: { sequenceOrder: "asc" }, take: 2 },
    },
  });

  return (
    <>
      <PageHeader
        title="Jobs"
        description={
          canCreate
            ? "All jobs in the system. Create new bookings from here."
            : "Read-only view — Accounts cannot create or edit jobs."
        }
        action={
          canCreate ? (
            <Link
              href="/jobs/new"
              className="inline-flex min-h-11 items-center justify-center rounded-md bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] focus-visible:ring-offset-2"
            >
              Create job
            </Link>
          ) : undefined
        }
      />

      {created ? (
        <div className="mb-4">
          <Notice tone="success" title="Job created">
            The new job has been added to the list below.
          </Notice>
        </div>
      ) : null}
      {accountCreated ? (
        <div className="mb-4">
          <Notice tone="success" title="Account created">
            You can now select the new account when creating a job.
          </Notice>
        </div>
      ) : null}

      {!canCreate ? (
        <div className="mt-4">
          <Notice tone="info">
            You are viewing as <strong>Accounts</strong> — no create or edit
            controls are shown.
          </Notice>
        </div>
      ) : null}

      {jobs.length === 0 ? (
        <div className="mt-8 border border-dashed border-[var(--color-border)] bg-[var(--color-surface)] px-6 py-12 text-center">
          <p className="font-display text-lg font-medium text-[var(--color-text)]">
            No jobs yet
          </p>
          <p className="mt-2 text-sm text-[var(--color-text-muted)]">
            {canCreate
              ? "Create your first job to get started."
              : "Jobs will appear here once Ops has created them."}
          </p>
          {canCreate ? (
            <Link
              href="/jobs/new"
              className="mt-4 inline-flex min-h-11 items-center justify-center rounded-md bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-[var(--color-primary-fg)]"
            >
              Create job
            </Link>
          ) : null}
        </div>
      ) : (
        <div className="mt-6 overflow-x-auto border border-[var(--color-border)] bg-[var(--color-surface)]">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Docket</th>
                <th scope="col">Account</th>
                <th scope="col">Route</th>
                <th scope="col">Vehicle</th>
                <th scope="col" className="num">
                  Quote
                </th>
                <th scope="col" className="num">
                  Driver cost
                </th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => {
                const collection = job.stops.find((s) => s.type === "COLLECTION");
                const delivery = job.stops.find((s) => s.type === "DELIVERY");
                return (
                  <tr key={job.id}>
                    <td className="font-medium">
                      <Link
                        href={`/jobs/${job.id}`}
                        className="underline-offset-2 hover:underline"
                      >
                        {job.docketRef}
                      </Link>
                    </td>
                    <td>{job.account.name}</td>
                    <td className="max-w-xs truncate text-[var(--color-text-muted)]">
                      {collection?.address ?? "—"} → {delivery?.address ?? "—"}
                    </td>
                    <td>{job.vehicleType}</td>
                    <td className="num">{formatMoney(job.quote)}</td>
                    <td className="num">{formatMoney(job.driverCost)}</td>
                    <td>
                      <StatusBadge status={job.status} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
