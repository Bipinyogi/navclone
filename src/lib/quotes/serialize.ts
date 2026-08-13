import type { Quote } from "@prisma/client";

function dec(value: { toString(): string } | null | undefined) {
  return value == null ? null : value.toString();
}

export function serializeQuote(quote: Quote) {
  return {
    id: quote.id,
    accountId: quote.accountId,
    vehicleType: quote.vehicleType,
    collectionPostcode: quote.collectionPostcode,
    deliveryPostcode: quote.deliveryPostcode,
    collectionAddress: quote.collectionAddress,
    deliveryAddress: quote.deliveryAddress,
    engineTotal: dec(quote.engineTotal),
    total: dec(quote.total),
    isManualOverride: quote.isManualOverride,
    overrideReason: quote.overrideReason,
    convertedJobId: quote.convertedJobId,
    createdById: quote.createdById,
    createdAt: quote.createdAt.toISOString(),
    updatedAt: quote.updatedAt.toISOString(),
  };
}
