import Link from "next/link";
import { redirect } from "next/navigation";
import { Role } from "@prisma/client";
import { getSessionUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

const sections = [
  { href: "/admin/master-db/jobs", label: "Jobs", api: "/api/master-db/jobs" },
  {
    href: "/admin/master-db/job-stops",
    label: "Job stops",
    api: "/api/master-db/job-stops",
  },
  {
    href: "/admin/master-db/accounts",
    label: "Accounts",
    api: "/api/master-db/accounts",
  },
  { href: "/admin/master-db/users", label: "Users", api: "/api/master-db/users" },
  {
    href: "/admin/master-db/pricing-rules",
    label: "Pricing rules",
    api: "/api/master-db/pricing-rules",
  },
] as const;

export default async function MasterDbIndexPage() {
  const session = await getSessionUser();
  if (!session) redirect("/login");
  if (session.role !== Role.ADMIN) {
    redirect("/login");
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-12">
      <h1 className="text-2xl font-semibold text-zinc-900">Master DB</h1>
      <p className="mt-2 text-sm text-zinc-600">
        Admin-only raw CRUD. Job and JobStop writes go through{" "}
        <code className="text-xs">JobEditLog</code> (mandatory note when status ≥
        Delivered). Signed in as {session.email}.
      </p>
      <ul className="mt-8 space-y-3">
        {sections.map((s) => (
          <li key={s.href}>
            <Link
              href={s.href}
              className="block rounded-lg border border-zinc-200 px-4 py-3 text-zinc-900 hover:bg-zinc-50"
            >
              <span className="font-medium">{s.label}</span>
              <span className="mt-1 block text-xs text-zinc-500">{s.api}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-8 text-xs text-zinc-500">
        InvoiceLine lock: POST /api/master-db/invoice-lines (API / HTTP tests only
        in Phase 1).
      </p>
    </main>
  );
}
