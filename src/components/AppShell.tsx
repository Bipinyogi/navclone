import Link from "next/link";
import type { Role } from "@prisma/client";
import { signOutAction } from "@/app/login/actions";
import { RoleBadge } from "@/components/RoleBadge";
import { Button } from "@/components/ui/Button";
import type { SessionUser } from "@/lib/auth/session";

type NavItem = {
  href: string;
  label: string;
  roles: Role[];
};

const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", roles: ["OPS", "ACCOUNTS", "ADMIN"] },
  { href: "/jobs", label: "Jobs", roles: ["OPS", "ACCOUNTS", "ADMIN"] },
  { href: "/quotes", label: "Quotes", roles: ["OPS", "ACCOUNTS", "ADMIN"] },
  { href: "/jobs/new", label: "Create job", roles: ["OPS", "ADMIN"] },
  { href: "/quotes/new", label: "New quote", roles: ["OPS", "ADMIN"] },
  { href: "/accounts/new", label: "New account", roles: ["OPS", "ADMIN"] },
];

type AppShellProps = {
  session: SessionUser;
  children: React.ReactNode;
};

export function AppShell({ session, children }: AppShellProps) {
  const visibleNav = NAV_ITEMS.filter((item) =>
    item.roles.includes(session.role),
  );

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-[var(--color-border)] bg-[var(--color-surface)]">
        <div className="mx-auto flex w-full max-w-6xl items-center gap-6 px-4 py-3 sm:px-6">
          <Link
            href="/dashboard"
            className="font-display text-lg font-semibold tracking-tight text-[var(--color-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] focus-visible:ring-offset-2"
          >
            SDC Ops
          </Link>
          <nav
            aria-label="Main"
            className="hidden flex-1 items-center gap-1 sm:flex"
          >
            {visibleNav.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="rounded-md px-3 py-2 text-sm font-medium text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]"
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-medium text-[var(--color-text)]">
                {session.user.name}
              </p>
              <p className="text-xs text-[var(--color-text-subtle)]">
                {session.email}
              </p>
            </div>
            <RoleBadge role={session.role} />
            <form action={signOutAction}>
              <Button type="submit" variant="ghost" className="min-h-11 px-3">
                Sign out
              </Button>
            </form>
          </div>
        </div>
        <nav
          aria-label="Mobile"
          className="flex gap-1 overflow-x-auto border-t border-[var(--color-border)] px-4 py-2 sm:hidden"
        >
          {visibleNav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="shrink-0 rounded-md px-3 py-2 text-sm font-medium text-[var(--color-text-muted)]"
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        {children}
      </main>
    </div>
  );
}
