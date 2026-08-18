"use client";

import { useState } from "react";

type InviteResult = {
  inviteUrl?: string;
  emailDelivered?: boolean;
  emailProvider?: string;
  note?: string;
  error?: string;
  email?: string;
  role?: string;
};

export default function InviteForm() {
  const [result, setResult] = useState<InviteResult | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setResult(null);
    const fd = new FormData(e.currentTarget);
    const res = await fetch("/api/invites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: fd.get("name"),
        email: fd.get("email"),
        role: fd.get("role"),
      }),
    });
    const data = (await res.json()) as InviteResult;
    if (!res.ok) {
      setResult({ error: data.error ?? "Invite failed" });
    } else {
      setResult(data);
    }
    setPending(false);
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm">
        <span>Name</span>
        <input
          name="name"
          required
          className="rounded border border-zinc-300 px-3 py-2"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span>Email</span>
        <input
          name="email"
          type="email"
          required
          className="rounded border border-zinc-300 px-3 py-2"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span>Role</span>
        <select
          name="role"
          defaultValue="OPS"
          className="rounded border border-zinc-300 px-3 py-2"
        >
          <option value="OPS">OPS</option>
          <option value="ACCOUNTS">ACCOUNTS</option>
          <option value="ADMIN">ADMIN</option>
        </select>
      </label>
      <button
        type="submit"
        disabled={pending}
        className="rounded bg-zinc-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
      >
        {pending ? "Creating…" : "Create invite"}
      </button>
      {result?.error ? (
        <p className="text-sm text-red-600">{result.error}</p>
      ) : null}
      {result?.inviteUrl ? (
        <div className="rounded border border-zinc-200 bg-white p-3 text-sm">
          <p className="font-medium text-zinc-900">Invite created</p>
          <p className="mt-1 break-all text-zinc-700">{result.inviteUrl}</p>
          <p className="mt-2 text-zinc-500">
            Email: {result.emailDelivered ? "sent via Resend" : "not sent"} (
            {result.emailProvider}). {result.note}
          </p>
        </div>
      ) : null}
    </form>
  );
}
