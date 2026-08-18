import Link from "next/link";
import { Role } from "@prisma/client";
import { PageHeader } from "@/components/PageHeader";
import { RoleBadge } from "@/components/RoleBadge";
import { Notice } from "@/components/ui/Notice";
import { requirePageSession } from "@/lib/auth/page-guards";
import { prisma } from "@/lib/prisma";
import JobsCompletedChart from "@/components/JobsCompletedChart";

export const dynamic = "force-dynamic";

type DashboardPageProps = {
  searchParams: Promise<{ denied?: string }>;
};

export default async function DashboardPage({ searchParams }: DashboardPageProps) {
  const session = await requirePageSession();
  const { denied } = await searchParams;
  const jobCount = await prisma.job.count();
  const accountCount = await prisma.account.count();

  const canCreateJob =
    session.role === Role.OPS || session.role === Role.ADMIN;
  const canCreateAccount =
    session.role === Role.OPS || session.role === Role.ADMIN;

  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Your workspace for Same Day Courier internal operations."
      />

      {denied ? (
        <div className="mb-6">
          <Notice tone="warning" title="Access denied">
          That page is not available for your role. Contact an Admin if you
          need additional access.
          </Notice>
        </div>
      ) : null}

      {/* Primary view: jobs completed chart */}
      <div className="mt-6">
        <JobsCompletedChart />
      </div>

      <section className="mt-6 grid gap-8 lg:grid-cols-[1fr_280px]">
        <div className="space-y-6">
          <div className="border border-[var(--color-border)] bg-[var(--color-surface)] px-5 py-4">
            <p className="text-xs font-semibold tracking-wide text-[var(--color-text-subtle)] uppercase">
              Signed in as
            </p>
            <p className="mt-2 font-display text-xl font-semibold text-[var(--color-text)]">
              {session.user.name}
            </p>
            <p className="mt-1 text-sm text-[var(--color-text-muted)]">
              {session.email}
            </p>
            <div className="mt-3">
              <RoleBadge role={session.role} />
            </div>
          </div>

          {session.role === Role.ACCOUNTS ? (
            <Notice tone="info" title="Read-only access">
              Accounts can view jobs and pricing fields but cannot create or
              edit jobs. Use the job list to review work ready for invoicing
              (Phase 5).
            </Notice>
          ) : null}

          {session.role === Role.ADMIN ? (
            <Notice tone="info" title="Administrator">
              Full access to jobs and accounts. Master DB and user invites remain
              in the Admin area — not part of this demo shell.
            </Notice>
          ) : null}

          {session.role === Role.OPS ? (
            <Notice tone="info" title="Operations">
              Create jobs, add accounts (simplified), and manage day-to-day
              courier work. Quote entry is manual in Phase 1 — the pricing
              engine arrives in Phase 2.
            </Notice>
          ) : null}
        </div>

        <aside className="space-y-4">
          <div className="border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-4">
            <p className="text-xs font-semibold tracking-wide text-[var(--color-text-subtle)] uppercase">
              At a glance
            </p>
            <dl className="mt-3 space-y-3 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-[var(--color-text-muted)]">Jobs</dt>
                <dd className="font-medium tabular-nums">{jobCount}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[var(--color-text-muted)]">Accounts</dt>
                <dd className="font-medium tabular-nums">{accountCount}</dd>
              </div>
            </dl>
          </div>

          <div className="flex flex-col gap-2">
            <p className="text-xs font-semibold tracking-wide text-[var(--color-text-subtle)] uppercase">
              Quick actions
            </p>
            {canCreateJob ? (
              <Link
                href="/jobs/new"
                className="inline-flex min-h-11 w-full items-center justify-center rounded-md bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] focus-visible:ring-offset-2"
              >
                Create job
              </Link>
            ) : (
              <p className="text-sm text-[var(--color-text-subtle)]">
                Job creation is not available for Accounts.
              </p>
            )}
            {canCreateAccount ? (
              <Link
                href="/accounts/new"
                className="inline-flex min-h-11 w-full items-center justify-center rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2 text-sm font-medium text-[var(--color-text)] transition-colors hover:bg-[var(--color-surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-border-strong)] focus-visible:ring-offset-2"
              >
                New account (simplified)
              </Link>
            ) : null}
            <Link
              href="/jobs"
              className="inline-flex min-h-11 w-full items-center justify-center rounded-md px-4 py-2 text-sm font-medium text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-border)] focus-visible:ring-offset-2"
            >
              View all jobs
            </Link>
          </div>
        </aside>
      </section>
    </>
  );
}
