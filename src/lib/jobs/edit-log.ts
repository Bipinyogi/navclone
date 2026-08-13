import type { Job, JobStop, Prisma, StopStatus, StopType } from "@prisma/client";
import { prisma } from "@/lib/prisma";

type JobScalarField = keyof Pick<
  Job,
  | "accountId"
  | "vehicleType"
  | "quote"
  | "driverCost"
  | "status"
  | "driverId"
  | "eta"
>;

// engineQuote intentionally omitted — immutable; convert-to-job is the only writer.
const TRACKED_FIELDS: readonly JobScalarField[] = [
  "accountId",
  "vehicleType",
  "quote",
  "driverCost",
  "status",
  "driverId",
  "eta",
];

function serializeValue(value: unknown): string | null {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object" && "toString" in value) {
    return String(value);
  }
  return String(value);
}

export type JobPatchInput = Partial<{
  accountId: string;
  vehicleType: string;
  quote: string | number | null;
  driverCost: string | number | null;
  status: Job["status"];
  driverId: string | null;
  eta: string | null;
}>;

export function pickJobPatch(body: JobPatchInput): JobPatchInput {
  const out: JobPatchInput = {};
  for (const key of TRACKED_FIELDS) {
    if (key in body) {
      (out as Record<string, unknown>)[key] = body[key];
    }
  }
  return out;
}

export function fieldsChanging(
  before: Job,
  patch: JobPatchInput,
): string[] {
  const changed: string[] = [];
  for (const field of TRACKED_FIELDS) {
    if (!(field in patch)) continue;
    const next = patch[field];
    const prev = before[field];
    const prevStr = serializeValue(prev);
    const nextStr = serializeValue(next);
    if (prevStr !== nextStr) changed.push(field);
  }
  return changed;
}

function toPrismaUpdate(
  patch: JobPatchInput,
): Prisma.JobUpdateInput {
  const data: Prisma.JobUpdateInput = {};
  if ("accountId" in patch && patch.accountId !== undefined) {
    data.account = { connect: { id: patch.accountId } };
  }
  if ("vehicleType" in patch && patch.vehicleType !== undefined) {
    data.vehicleType = patch.vehicleType;
  }
  if ("quote" in patch) {
    data.quote =
      patch.quote == null || patch.quote === ""
        ? null
        : patch.quote;
  }
  if ("driverCost" in patch) {
    data.driverCost =
      patch.driverCost == null || patch.driverCost === ""
        ? null
        : patch.driverCost;
  }
  if ("status" in patch && patch.status !== undefined) {
    data.status = patch.status;
  }
  if ("driverId" in patch) {
    data.driver =
      patch.driverId == null
        ? { disconnect: true }
        : { connect: { id: patch.driverId } };
  }
  if ("eta" in patch) {
    data.eta =
      patch.eta == null || patch.eta === ""
        ? null
        : new Date(patch.eta);
  }
  return data;
}

/** Apply patch + one JobEditLog row per changed field (same path for normal + Master DB). */
export async function applyJobPatchWithLogs(params: {
  jobId: string;
  editedById: string;
  before: Job;
  patch: JobPatchInput;
  note?: string;
}) {
  const { jobId, editedById, before, patch, note } = params;
  // Defense in depth: JobPatchInput omits engineQuote; reject cast/bypass attempts.
  if (Object.hasOwn(patch as object, "engineQuote")) {
    throw new Error(
      "engineQuote is immutable and can only be set via quote convert-to-job",
    );
  }
  const changedFields = fieldsChanging(before, patch);
  if (changedFields.length === 0) {
    return before;
  }

  const prismaData = toPrismaUpdate(patch);

  return prisma.$transaction(async (tx) => {
    for (const field of changedFields) {
      await tx.jobEditLog.create({
        data: {
          jobId,
          editedById,
          fieldChanged: field,
          oldValue: serializeValue(before[field as JobScalarField]),
          newValue: serializeValue(patch[field as keyof JobPatchInput]),
          note: note?.trim() || null,
        },
      });
    }
    return tx.job.update({
      where: { id: jobId },
      data: prismaData,
    });
  });
}

type StopScalarField = keyof Pick<
  JobStop,
  "sequenceOrder" | "type" | "address" | "status" | "podSigneeName" | "podTimestamp"
>;

const STOP_TRACKED: readonly StopScalarField[] = [
  "sequenceOrder",
  "type",
  "address",
  "status",
  "podSigneeName",
  "podTimestamp",
];

export type JobStopPatchInput = Partial<{
  sequenceOrder: number;
  type: StopType;
  address: string;
  status: StopStatus;
  podSigneeName: string | null;
  podTimestamp: string | null;
}>;

export function pickJobStopPatch(body: JobStopPatchInput): JobStopPatchInput {
  const out: JobStopPatchInput = {};
  for (const key of STOP_TRACKED) {
    if (key in body) {
      (out as Record<string, unknown>)[key] = body[key];
    }
  }
  return out;
}

function stopFieldsChanging(
  before: JobStop,
  patch: JobStopPatchInput,
): StopScalarField[] {
  const changed: StopScalarField[] = [];
  for (const field of STOP_TRACKED) {
    if (!(field in patch)) continue;
    const next = patch[field];
    const prev = before[field];
    if (serializeValue(prev) !== serializeValue(next)) changed.push(field);
  }
  return changed;
}

/** JobStop Master DB updates — logs under parent jobId with stop-prefixed field names. */
export async function applyJobStopPatchWithLogs(params: {
  stop: JobStop;
  editedById: string;
  patch: JobStopPatchInput;
  note?: string;
}) {
  const { stop, editedById, patch, note } = params;
  const changed = stopFieldsChanging(stop, patch);
  if (changed.length === 0) return stop;

  const data: Prisma.JobStopUpdateInput = {};
  if ("sequenceOrder" in patch && patch.sequenceOrder !== undefined) {
    data.sequenceOrder = patch.sequenceOrder;
  }
  if ("type" in patch && patch.type !== undefined) data.type = patch.type;
  if ("address" in patch && patch.address !== undefined) {
    data.address = patch.address;
  }
  if ("status" in patch && patch.status !== undefined) data.status = patch.status;
  if ("podSigneeName" in patch) data.podSigneeName = patch.podSigneeName ?? null;
  if ("podTimestamp" in patch) {
    data.podTimestamp =
      patch.podTimestamp == null || patch.podTimestamp === ""
        ? null
        : new Date(patch.podTimestamp);
  }

  return prisma.$transaction(async (tx) => {
    for (const field of changed) {
      await tx.jobEditLog.create({
        data: {
          jobId: stop.jobId,
          editedById,
          fieldChanged: `stop.${stop.id}.${field}`,
          oldValue: serializeValue(stop[field]),
          newValue: serializeValue(patch[field as keyof JobStopPatchInput]),
          note: note?.trim() || null,
        },
      });
    }
    return tx.jobStop.update({ where: { id: stop.id }, data });
  });
}
