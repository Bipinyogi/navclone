import type { Job, JobStop, Account, User, PricingRule } from "@prisma/client";

function dec(value: { toString(): string } | null | undefined) {
  return value == null ? null : value.toString();
}

export function serializeJob(
  job: Job & { stops?: JobStop[]; invoiceLine?: { id: string } | null },
) {
  return {
    id: job.id,
    docketRef: job.docketRef,
    accountId: job.accountId,
    vehicleType: job.vehicleType,
    quote: dec(job.quote),
    // Frozen Quote.engineTotal at convert-to-job; null for Phase 1 direct-create jobs.
    engineQuote: dec(job.engineQuote),
    driverCost: dec(job.driverCost),
    status: job.status,
    driverId: job.driverId,
    eta: job.eta?.toISOString() ?? null,
    createdById: job.createdById,
    createdAt: job.createdAt.toISOString(),
    hasInvoiceLine: Boolean(job.invoiceLine),
    stops: job.stops?.map(serializeStop),
  };
}

export function serializeStop(stop: JobStop) {
  return {
    id: stop.id,
    jobId: stop.jobId,
    sequenceOrder: stop.sequenceOrder,
    type: stop.type,
    address: stop.address,
    status: stop.status,
    podSigneeName: stop.podSigneeName,
    podTimestamp: stop.podTimestamp?.toISOString() ?? null,
  };
}

export function serializeAccount(account: Account) {
  return {
    id: account.id,
    name: account.name,
    billingEmail: account.billingEmail,
    address: account.address,
    pricingTier: account.pricingTier,
    vatTreatment: dec(account.vatTreatment),
    bookingNotes: account.bookingNotes,
    createdAt: account.createdAt.toISOString(),
  };
}

export function serializeUser(user: User) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    authUserId: user.authUserId,
    createdAt: user.createdAt.toISOString(),
  };
}

export function serializePricingRule(rule: PricingRule) {
  return {
    id: rule.id,
    tier: rule.tier,
    vehicleType: rule.vehicleType,
    mileBandMin: rule.mileBandMin,
    mileBandMax: rule.mileBandMax,
    baseRate: dec(rule.baseRate),
    perMileRate: dec(rule.perMileRate),
    londonSurcharge: dec(rule.londonSurcharge),
    centralLondonSurcharge: dec(rule.centralLondonSurcharge),
    overnightHoldSurcharge: dec(rule.overnightHoldSurcharge),
    weekendHoldSurcharge: dec(rule.weekendHoldSurcharge),
    weekendJobSurcharge: dec(rule.weekendJobSurcharge),
    multiDropSurcharge: dec(rule.multiDropSurcharge),
    handballSurcharge: dec(rule.handballSurcharge),
    cxFallbackMultiplier: dec(rule.cxFallbackMultiplier),
  };
}
