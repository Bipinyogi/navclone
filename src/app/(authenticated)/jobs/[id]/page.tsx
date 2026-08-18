import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { Notice } from "@/components/ui/Notice";
import { requirePageSession } from "@/lib/auth/page-guards";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ id: string }> };

function formatMoney(value: { toString(): string } | null | undefined) {
  if (value == null) return "—";
  return `£${Number(value.toString()).toFixed(2)}`;
}

function moneyEqual(
  a: { toString(): string } | null,
  b: { toString(): string } | null,
) {
  if (a == null || b == null) return a == null && b == null;
  return a.toString() === b.toString();
}

export default async function JobDetailPage({ params }: PageProps) {
  await requirePageSession();
  const { id } = await params;

  const job = await prisma.job.findUnique({
    where: { id },
    include: {
      account: { select: { name: true } },
      stops: { orderBy: { sequenceOrder: "asc" } },
      sourceQuote: true,
      editLogs: {
        orderBy: { createdAt: "asc" },
        take: 20,
        include: { editedBy: { select: { name: true } } },
      },
    },
  });
  if (!job) notFound();

  const diverged =
    job.engineQuote != null &&
    job.quote != null &&
    !moneyEqual(job.engineQuote, job.quote);

  const overrideLog = job.editLogs.find(
    (l) =>
      l.fieldChanged === "quote" &&
      (l.note?.includes("isManualOverride=true") ?? false),
  );
  const overrideReasonFromLog = overrideLog?.note?.match(
    /overrideReason:\s*(.+)$/,
  )?.[1];

  return (
    <>
      <PageHeader
        title={`Job ${job.docketRef}`}
        description={`${job.account.name} · ${job.vehicleType}`}
        action={
          <Link
            href="/jobs"
            className="text-sm text-[var(--color-text-muted)] underline-offset-2 hover:underline"
          >
            Back to jobs
          </Link>
        }
      />

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <StatusBadge status={job.status} />
      </div>

      {diverged ? (
        <div className="mb-6">
          <Notice tone="warning" title="Quote diverged from engine snapshot">
            Engine: {formatMoney(job.engineQuote)} / Quoted:{" "}
            {formatMoney(job.quote)}
            {overrideReasonFromLog
              ? ` (override: ${overrideReasonFromLog})`
              : job.sourceQuote?.overrideReason
                ? ` (override: ${job.sourceQuote.overrideReason})`
                : " (override)"}
          </Notice>
        </div>
      ) : (
        <dl className="mb-8 grid gap-4 sm:grid-cols-3">
          <div>
            <dt className="text-xs uppercase tracking-wide text-[var(--color-text-subtle)]">
              Quoted
            </dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums">
              {formatMoney(job.quote)}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-[var(--color-text-subtle)]">
              Engine snapshot
            </dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums">
              {formatMoney(job.engineQuote)}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-[var(--color-text-subtle)]">
              Driver cost
            </dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums">
              {formatMoney(job.driverCost)}
            </dd>
          </div>
        </dl>
      )}

      {diverged ? (
        <dl className="mb-8 grid gap-4 sm:grid-cols-3">
          <div>
            <dt className="text-xs uppercase tracking-wide text-[var(--color-text-subtle)]">
              Engine
            </dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums">
              {formatMoney(job.engineQuote)}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-[var(--color-text-subtle)]">
              Quoted
            </dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums">
              {formatMoney(job.quote)}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-[var(--color-text-subtle)]">
              Driver cost
            </dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums">
              {formatMoney(job.driverCost)}
            </dd>
          </div>
        </dl>
      ) : null}

      <section className="mb-8">
        <h2 className="mb-3 font-display text-lg font-semibold">Stops</h2>
        <ol className="space-y-2 text-sm">
          {job.stops.map((s) => (
            <li key={s.id}>
              <span className="font-medium">{s.sequenceOrder}. {s.type}</span>{" "}
              — {s.address}
            </li>
          ))}
        </ol>
      </section>

      {job.sourceQuote ? (
        <p className="mb-6 text-sm text-[var(--color-text-muted)]">
          Source quote:{" "}
          <Link
            href={`/quotes/${job.sourceQuote.id}`}
            className="underline-offset-2 hover:underline"
          >
            {job.sourceQuote.id.slice(0, 8)}…
          </Link>
        </p>
      ) : null}

      {job.editLogs.length > 0 ? (
        <section>
          <h2 className="mb-3 font-display text-lg font-semibold">Edit log</h2>
          <ul className="space-y-2 text-sm text-[var(--color-text-muted)]">
            {job.editLogs.map((log) => (
              <li key={log.id}>
                <span className="font-medium text-[var(--color-text)]">
                  {log.fieldChanged}
                </span>
                : {log.oldValue ?? "—"} → {log.newValue ?? "—"}
                {log.note ? ` — ${log.note}` : ""}{" "}
                <span className="text-[var(--color-text-subtle)]">
                  ({log.editedBy.name})
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
