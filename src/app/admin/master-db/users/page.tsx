"use client";

import { useCallback, useEffect, useState } from "react";

type UserRow = { id: string; name: string; email: string; role: string };

export default function MasterDbUsersPage() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("OPS");
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/master-db/users");
    const data = await res.json();
    setUsers(data.users ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function createUser(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/master-db/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, role }),
    });
    const data = await res.json();
    setMessage(res.ok ? `Created ${data.user?.email}` : data.error);
    if (res.ok) await load();
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-2xl font-semibold text-zinc-900">Master DB — Users</h1>
      <ul className="mt-6 space-y-2 text-sm">
        {users.map((u) => (
          <li key={u.id} className="rounded border px-3 py-2">
            {u.email} — {u.role}
          </li>
        ))}
      </ul>
      <form onSubmit={createUser} className="mt-8 space-y-3 rounded-lg border p-4">
        <input
          className="w-full rounded border px-3 py-2 text-sm"
          placeholder="Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <input
          className="w-full rounded border px-3 py-2 text-sm"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <select
          className="w-full rounded border px-3 py-2 text-sm"
          value={role}
          onChange={(e) => setRole(e.target.value)}
        >
          <option value="OPS">OPS</option>
          <option value="ACCOUNTS">ACCOUNTS</option>
          <option value="ADMIN">ADMIN</option>
        </select>
        <button type="submit" className="rounded bg-zinc-900 px-4 py-2 text-sm text-white">
          Create user row
        </button>
        {message && <p className="text-sm">{message}</p>}
      </form>
    </main>
  );
}
