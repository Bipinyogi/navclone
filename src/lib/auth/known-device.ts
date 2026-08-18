import { prisma } from "@/lib/prisma";

export async function findKnownDevice(userId: string, fingerprint: string) {
  return prisma.knownDevice.findUnique({
    where: {
      userId_fingerprint: { userId, fingerprint },
    },
  });
}

export async function rememberDevice(input: {
  userId: string;
  fingerprint: string;
  label: string;
  ip: string;
}) {
  return prisma.knownDevice.upsert({
    where: {
      userId_fingerprint: {
        userId: input.userId,
        fingerprint: input.fingerprint,
      },
    },
    create: {
      userId: input.userId,
      fingerprint: input.fingerprint,
      label: input.label,
      ipLastSeen: input.ip,
    },
    update: {
      lastSeenAt: new Date(),
      ipLastSeen: input.ip,
      label: input.label,
    },
  });
}
