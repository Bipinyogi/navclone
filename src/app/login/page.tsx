import LoginForm from "./LoginForm";

export default function LoginPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <div className="mb-8 text-center">
        <p className="font-display text-2xl font-semibold tracking-tight text-[var(--color-text)]">
          SDC Ops
        </p>
        <p className="mt-1 text-sm text-[var(--color-text-muted)]">
          Same Day Courier — internal operations
        </p>
      </div>
      <div className="w-full max-w-md border border-[var(--color-border)] bg-[var(--color-surface)] px-6 py-8 shadow-sm">
        <LoginForm />
      </div>
    </main>
  );
}
