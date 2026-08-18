type NoticeTone = "info" | "warning" | "success";

const toneClass: Record<NoticeTone, string> = {
  info: "border-[var(--color-border)] bg-[var(--color-surface-muted)] text-[var(--color-text-muted)]",
  warning:
    "border-[var(--color-warning)]/40 bg-[var(--color-warning-bg)] text-[var(--color-text)]",
  success:
    "border-[var(--color-success)]/40 bg-[var(--color-success-bg)] text-[var(--color-text)]",
};

type NoticeProps = {
  tone?: NoticeTone;
  title?: string;
  children: React.ReactNode;
};

export function Notice({ tone = "info", title, children }: NoticeProps) {
  return (
    <div
      className={`rounded-md border px-4 py-3 text-sm leading-relaxed ${toneClass[tone]}`}
      role="status"
    >
      {title ? <p className="mb-1 font-medium">{title}</p> : null}
      {children}
    </div>
  );
}
