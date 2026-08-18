import type { JobStatus } from "@prisma/client";
import { JOB_STATUS_LABELS } from "@/lib/ui/constants";

const statusClass: Record<JobStatus, string> = {
  BOOKED: "bg-[var(--status-booked-bg)] text-[var(--status-booked-fg)]",
  QUOTE_APPROVED:
    "bg-[var(--status-quote-bg)] text-[var(--status-quote-fg)]",
  DRIVER_ASSIGNED:
    "bg-[var(--status-driver-bg)] text-[var(--status-driver-fg)]",
  IN_TRANSIT: "bg-[var(--status-transit-bg)] text-[var(--status-transit-fg)]",
  DELIVERED:
    "bg-[var(--status-delivered-bg)] text-[var(--status-delivered-fg)]",
  INVOICED: "bg-[var(--status-invoiced-bg)] text-[var(--status-invoiced-fg)]",
};

type StatusBadgeProps = {
  status: JobStatus;
};

export function StatusBadge({ status }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-medium tracking-wide uppercase ${statusClass[status]}`}
    >
      {JOB_STATUS_LABELS[status]}
    </span>
  );
}
