"use client";

import { useCallback, useEffect, useState } from "react";

type AccountRow = {
  id: string;
  name: string;
  billingEmail: string;
  pricingTier: string;
};

export default function MasterDbAccountsPage() {
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [name, setName] = useState("");
  const [billingEmail, setBillingEmail] = useState("");
  const [address, setAddress] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/master-db/accounts");
    const data = await res.json();
    setAccounts(data.accounts ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function createAccount(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    const res = await fetch("/api/master-db/accounts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, billingEmail, address, pricingTier: "NEW" }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMessage(data.error ?? `HTTP ${res.status}`);
      return;
    }
    setMessage(`Created ${data.account?.name}`);
    setName("");
    setBillingEmail("");
    setAddress("");
    await load();
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-2xl font-semibold text-zinc-900">Master DB — Accounts</h1>
      <ul className="mt-6 space-y-2 text-sm">
        {accounts.map((a) => (
          <li key={a.id} className="rounded border px-3 py-2">
            {a.name} — {a.billingEmail} ({a.pricingTier})
          </li>
        ))}
      </ul>
      <form onSubmit={createAccount} className="mt-8 space-y-3 rounded-lg border p-4">
        <input
          className="w-full rounded border px-3 py-2 text-sm"
          placeholder="Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <input
          className="w-full rounded border px-3 py-2 text-sm"
          placeholder="Billing email"
          value={billingEmail}
          onChange={(e) => setBillingEmail(e.target.value)}
          required
        />
        <input
          className="w-full rounded border px-3 py-2 text-sm"
          placeholder="Address"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          required
        />
        <button type="submit" className="rounded bg-zinc-900 px-4 py-2 text-sm text-white">
          Create account
        </button>
        {message && <p className="text-sm">{message}</p>}
      </form>
    </main>
  );
}
