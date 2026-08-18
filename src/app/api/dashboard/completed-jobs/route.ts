import { NextResponse } from "next/server";
import { Role, JobStatus } from "@prisma/client";
import { withRoleGuard } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

type Period = "1D" | "7D" | "30D" | "90D" | "1Y" | "4Y";
const VALID_PERIODS: Period[] = ["1D", "7D", "30D", "90D", "1Y", "4Y"];

function startOf(period: Period): Date {
  const now = new Date();
  const msAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000);
  switch (period) {
    case "1D":  return msAgo(24);
    case "7D":  return msAgo(7 * 24);
    case "30D": return msAgo(30 * 24);
    case "90D": return msAgo(90 * 24);
    case "1Y":  return msAgo(365 * 24);
    case "4Y":  return msAgo(4 * 365 * 24);
  }
}

const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

function bucketKey(d: Date, period: Period): string {
  switch (period) {
    case "1D":
      return `${d.getHours().toString().padStart(2, "0")}:00`;
    case "7D":
    case "30D":
      return d.toISOString().slice(0, 10);
    case "90D": {
      // Start of the ISO week (Monday)
      const mon = new Date(d);
      mon.setHours(0, 0, 0, 0);
      mon.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      return mon.toISOString().slice(0, 10);
    }
    case "1Y":
    case "4Y":
      return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  }
}

function buildBuckets(start: Date, period: Period): string[] {
  const now = new Date();
  const seen = new Set<string>();
  const result: string[] = [];

  const push = (d: Date) => {
    const k = bucketKey(d, period);
    if (!seen.has(k) && d <= now) { seen.add(k); result.push(k); }
  };

  switch (period) {
    case "1D":
      for (let h = 0; h < 24; h++) push(new Date(start.getTime() + h * 3_600_000));
      break;
    case "7D":
      for (let i = 0; i < 7; i++) push(new Date(start.getTime() + i * 86_400_000));
      break;
    case "30D":
      for (let i = 0; i < 30; i++) push(new Date(start.getTime() + i * 86_400_000));
      break;
    case "90D":
      for (let i = 0; i < 13; i++) push(new Date(start.getTime() + i * 7 * 86_400_000));
      break;
    case "1Y":
      for (let i = 0; i < 12; i++) {
        const d = new Date(start);
        d.setMonth(d.getMonth() + i);
        push(d);
      }
      break;
    case "4Y":
      for (let i = 0; i < 48; i++) {
        const d = new Date(start);
        d.setMonth(d.getMonth() + i);
        push(d);
      }
      break;
  }
  return result;
}

export const GET = withRoleGuard(
  [Role.OPS, Role.ACCOUNTS, Role.ADMIN],
  async (request: Request) => {
    const period = (new URL(request.url).searchParams.get("period") ?? "30D") as Period;
    if (!VALID_PERIODS.includes(period)) {
      return NextResponse.json({ error: "Invalid period" }, { status: 400 });
    }

    const start = startOf(period);
    const jobs = await prisma.job.findMany({
      where: { status: JobStatus.DELIVERED, createdAt: { gte: start } },
      select: { createdAt: true },
    });

    const buckets = buildBuckets(start, period);
    const counts = Object.fromEntries(buckets.map((b) => [b, 0]));
    for (const job of jobs) {
      const k = bucketKey(job.createdAt, period);
      if (k in counts) counts[k]++;
    }

    return NextResponse.json({
      total: jobs.length,
      data: buckets.map((b) => ({ label: b, count: counts[b] })),
    });
  },
);
