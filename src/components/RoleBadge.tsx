import type { Role } from "@prisma/client";

const roleClass: Record<Role, string> = {
  OPS: "bg-[var(--role-ops-bg)] text-[var(--role-ops-fg)]",
  ACCOUNTS: "bg-[var(--role-accounts-bg)] text-[var(--role-accounts-fg)]",
  ADMIN: "bg-[var(--role-admin-bg)] text-[var(--role-admin-fg)]",
};

type RoleBadgeProps = {
  role: Role;
};

export function RoleBadge({ role }: RoleBadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-semibold tracking-wide uppercase ${roleClass[role]}`}
    >
      {role}
    </span>
  );
}
