"use client";

import { useCallback, useEffect, useState } from "react";

type StopRow = {
  id: string;
  jobId: string;
  sequenceOrder: number;
  type: string;
  address: string;
};

export default function MasterDbJobStopsPage() {
  const [stops, setStops] = useState<StopRow[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/master-db/job-stops");
    const data = await res.json();
    setStops(data.stops ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function patchStop(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    const res = await fetch(`/api/master-db/job-stops/${selectedId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ note, address }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMessage(data.error ?? `HTTP ${res.status}`);
      return;
    }
    setMessage("Stop updated");
    await load();
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-2xl font-semibold text-zinc-900">Master DB — Job stops</h1>
      <ul className="mt-6 divide-y divide-zinc-100 rounded-lg border border-zinc-200">
        {stops.map((s) => (
          <li key={s.id} className="px-4 py-2 text-sm">
            #{s.sequenceOrder} {s.type} — {s.address}
          </li>
        ))}
      </ul>
      <form onSubmit={patchStop} className="mt-8 space-y-3 rounded-lg border p-4">
        <select
          className="w-full rounded border px-3 py-2 text-sm"
          value={selectedId}
          onChange={(e) => setSelectedId(e.target.value)}
          required
        >
          <option value="">Select stop…</option>
          {stops.map((s) => (
            <option key={s.id} value={s.id}>
              {s.address}
            </option>
          ))}
        </select>
        <input
          className="w-full rounded border px-3 py-2 text-sm"
          placeholder="New address"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
        />
        <input
          className="w-full rounded border px-3 py-2 text-sm"
          placeholder="Edit note (required if parent job ≥ Delivered)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <button type="submit" className="rounded bg-zinc-900 px-4 py-2 text-sm text-white">
          Patch stop
        </button>
        {message && <p className="text-sm">{message}</p>}
      </form>
    </main>
  );
}
