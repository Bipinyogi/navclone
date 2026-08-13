# Quote model + Job.engineQuote (Phase 1→2 bridge)

## Mapping

| Concept | Location | Notes |
|---|---|---|
| Live customer-billed amount | `Job.quote` | **Unchanged meaning** — Ops-editable until Invoiced |
| Engine snapshot at conversion | `Job.engineQuote` | Nullable for Phase 1 direct-create jobs; immutable after set |
| Pre-job engine total | `Quote.engineTotal` | Written by recalculate (stub until Phase 2) |
| Pre-job effective total | `Quote.total` | Starts = engineTotal; may diverge under override |
| Override flag / reason | `Quote.isManualOverride` / `Quote.overrideReason` | Reason required when flag true |

Convert copies: `Quote.engineTotal → Job.engineQuote`, `Quote.total → Job.quote`.

## JobEditLog encoding (no new columns)

Existing shape only (`fieldChanged`, `oldValue`, `newValue`, `note`).

On convert-to-job:
1. `fieldChanged=engineQuote`, `newValue=<engineTotal>`, `note=Converted from quote {id}`
2. `fieldChanged=quote`, `newValue=<total>`, `note=Converted from quote {id}` or, if override: `…; isManualOverride=true; overrideReason: {reason}`

## Pricing stub

`src/lib/quotes/pricing-stub.ts` — deterministic placeholder. **TODO(Phase 2)** real engine; do not invent CX multipliers.

## API

- `POST /api/quotes` — create (Ops/Admin); runs stub → engineTotal=total
- `GET /api/quotes`, `GET /api/quotes/:id` — Ops/Accounts/Admin
- `PATCH /api/quotes/:id` — override / input updates (Ops/Admin)
- `POST /api/quotes/:id/recalculate` — reject if override active
- `POST /api/quotes/:id/convert-to-job` — create Job + edit logs

## Tests

```bash
npm run test:quote-override      # unit (no DB)
npm run test:quote-override-db   # Prisma integration (needs migration applied)
```
