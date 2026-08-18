"use client";

import { useCallback, useEffect, useState } from "react";

type JobRow = {
  id: string;
  docketRef: string;
  status: string;
  quote: string | null;
  hasInvoiceLine: boolean;
};

export default function MasterDbJobsPage() {
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [note, setNote] = useState("");
  const [quote, setQuote] = useState("");
  const [status, setStatus] = useState("DELIVERED");
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/master-db/jobs");
    const data = await res.json();
    setJobs(data.jobs ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function patchJob(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    const res = await fetch(`/api/master-db/jobs/${selectedId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        note,
        quote: quote || undefined,
        status,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMessage(data.error ?? `HTTP ${res.status}`);
      return;
    }
    setMessage(`Updated ${data.job?.docketRef}`);
    await load();
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-2xl font-semibold text-zinc-900">Master DB — Jobs</h1>
      <p className="mt-2 text-sm text-zinc-600">
        PATCH always writes JobEditLog rows. Note required when job status ≥
        Delivered.
      </p>

      {loading ? (
        <p className="mt-8 text-sm text-zinc-500">Loading…</p>
      ) : (
        <div className="mt-8 overflow-x-auto rounded-lg border border-zinc-200">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-zinc-50 text-zinc-600">
              <tr>
                <th className="px-3 py-2">Docket</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Quote</th>
                <th className="px-3 py-2">Invoiced</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((j) => (
                <tr key={j.id} className="border-t border-zinc-100">
                  <td className="px-3 py-2 font-mono text-xs">{j.docketRef}</td>
                  <td className="px-3 py-2">{j.status}</td>
                  <td className="px-3 py-2">{j.quote ?? "—"}</td>
                  <td className="px-3 py-2">{j.hasInvoiceLine ? "yes" : "no"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <form onSubmit={patchJob} className="mt-8 space-y-4 rounded-lg border border-zinc-200 p-4">
        <h2 className="font-medium text-zinc-900">Patch job</h2>
        <label className="block text-sm">
          Job
          <select
            className="mt-1 w-full rounded border border-zinc-300 px-3 py-2"
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            required
          >
            <option value="">Select…</option>
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.docketRef} ({j.status})
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          Edit note (required if status ≥ Delivered)
          <input
            className="mt-1 w-full rounded border border-zinc-300 px-3 py-2"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <label className="block text-sm">
          Quote
          <input
            className="mt-1 w-full rounded border border-zinc-300 px-3 py-2"
            value={quote}
            onChange={(e) => setQuote(e.target.value)}
          />
        </label>
        <label className="block text-sm">
          Status
          <select
            className="mt-1 w-full rounded border border-zinc-300 px-3 py-2"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            {[
              "BOOKED",
              "QUOTE_APPROVED",
              "DRIVER_ASSIGNED",
              "IN_TRANSIT",
              "DELIVERED",
              "INVOICED",
            ].map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          className="rounded bg-zinc-900 px-4 py-2 text-sm text-white hover:bg-zinc-800"
        >
          Save patch
        </button>
        {message && (
          <p className="text-sm text-zinc-700" role="status">
            {message}
          </p>
        )}
      </form>
    </main>
  );
}
