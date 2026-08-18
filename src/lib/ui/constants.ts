import type { JobStatus, PricingTier } from "@prisma/client";

/** Common vehicle codes used in pricing rules and smoke tests. */
export const VEHICLE_TYPES = ["SWB", "LWB", "MWB", "XLWB"] as const;

export const PRICING_TIER_LABELS: Record<PricingTier, string> = {
  OLD: "Old rate sheet",
  NEW: "New rate sheet",
  HIGHER_LIABILITY: "Higher liability",
};

export const JOB_STATUS_LABELS: Record<JobStatus, string> = {
  BOOKED: "Booked",
  QUOTE_APPROVED: "Quote approved",
  DRIVER_ASSIGNED: "Driver assigned",
  IN_TRANSIT: "In transit",
  DELIVERED: "Delivered",
  INVOICED: "Invoiced",
};
