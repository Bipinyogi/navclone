"use client";

import { useCallback, useEffect, useState } from "react";

type RuleRow = {
  id: string;
  tier: string;
  vehicleType: string;
  mileBandMin: number;
  mileBandMax: number | null;
};

export default function MasterDbPricingRulesPage() {
  const [rules, setRules] = useState<RuleRow[]>([]);
  const [vehicleType, setVehicleType] = useState("SWB");
  const [mileBandMin, setMileBandMin] = useState("0");
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/master-db/pricing-rules");
    const data = await res.json();
    setRules(data.pricingRules ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function createRule(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/master-db/pricing-rules", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tier: "NEW",
        vehicleType,
        mileBandMin: Number(mileBandMin),
        londonSurcharge: 0,
        centralLondonSurcharge: 0,
        overnightHoldSurcharge: 0,
        weekendHoldSurcharge: 0,
        weekendJobSurcharge: 0,
        multiDropSurcharge: 0,
        handballSurcharge: 0,
      }),
    });
    const data = await res.json();
    setMessage(res.ok ? "Rule created" : data.error);
    if (res.ok) await load();
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-2xl font-semibold text-zinc-900">
        Master DB — Pricing rules
      </h1>
      <p className="mt-2 text-sm text-zinc-600">
        Table exists for Phase 1 schema; rate population is Phase 2.
      </p>
      <ul className="mt-6 space-y-2 text-sm">
        {rules.map((r) => (
          <li key={r.id} className="rounded border px-3 py-2 font-mono text-xs">
            {r.tier} {r.vehicleType} {r.mileBandMin}-{r.mileBandMax ?? "∞"}
          </li>
        ))}
      </ul>
      <form onSubmit={createRule} className="mt-8 space-y-3 rounded-lg border p-4">
        <input
          className="w-full rounded border px-3 py-2 text-sm"
          value={vehicleType}
          onChange={(e) => setVehicleType(e.target.value)}
        />
        <input
          className="w-full rounded border px-3 py-2 text-sm"
          value={mileBandMin}
          onChange={(e) => setMileBandMin(e.target.value)}
        />
        <button type="submit" className="rounded bg-zinc-900 px-4 py-2 text-sm text-white">
          Create stub rule
        </button>
        {message && <p className="text-sm">{message}</p>}
      </form>
    </main>
  );
}
