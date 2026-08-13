import { Prisma } from "@prisma/client";

/**
 * Phase 2 pricing engine is NOT built yet (CLAUDE.md Section 4 Phase 2).
 *
 * TODO(Phase 2): Replace this stub with the real engine:
 *   - PricingRule rate tables (Old / New / Higher Liability)
 *   - Google Distance Matrix mileage in Ops-entered stop order
 *   - London / Central London surcharges
 *   - Overnight Hold / multi-drop / handball rules
 *   - CX-fallback multiplier — do NOT hardcode Higher Liability value (open Q §8)
 *
 * This stub only exists so POST /quotes/:id/recalculate can write a Decimal
 * engineTotal and tests/API contracts work. Values are deterministic placeholders,
 * NOT real rates.
 */
export type StubPricingInput = {
  vehicleType: string;
  collectionPostcode: string;
  deliveryPostcode: string;
  pricingTier?: string;
};

/** Deterministic placeholder — labeled stub; not production pricing. */
export function stubCalculateEngineTotal(
  input: StubPricingInput,
): Prisma.Decimal {
  const vehicleKey = input.vehicleType.trim().toUpperCase() || "UNKNOWN";
  // Tiny deterministic offset from vehicle name length so recalculate visibly refreshes
  // when vehicle changes, without inventing rate-table logic.
  const base = 100;
  const offset = vehicleKey.length % 10;
  return new Prisma.Decimal(`${base + offset}.00`);
}
