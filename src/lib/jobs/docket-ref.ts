import { prisma } from "@/lib/prisma";

/** SDC-YYYYMMDD-XXXX — sequential per calendar day. */
export async function generateDocketRef(): Promise<string> {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const prefix = `SDC-${y}${m}${d}-`;

  const latest = await prisma.job.findFirst({
    where: { docketRef: { startsWith: prefix } },
    orderBy: { docketRef: "desc" },
    select: { docketRef: true },
  });

  let seq = 1;
  if (latest) {
    const tail = latest.docketRef.slice(prefix.length);
    const parsed = Number.parseInt(tail, 10);
    if (Number.isFinite(parsed)) seq = parsed + 1;
  }

  return `${prefix}${String(seq).padStart(4, "0")}`;
}
