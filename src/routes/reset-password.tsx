import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { AsciiBackground } from "@/components/ascii-ocean/AsciiBackground";
import { localAuth } from "@/lib/auth";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Reset password · Shark Board" },
      {
        name: "description",
        content: "Set a new password for your Shark Board account.",
      },
      { property: "og:title", content: "Reset password · Shark Board" },
      { property: "og:description", content: "Set a new password for your Shark Board account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const [recovery, setRecovery] = useState<boolean | null>(true);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { error } = await localAuth.updateUser({ password });
      if (error) throw error;
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center px-4">
      <AsciiBackground />
      <div className="glass relative z-10 w-full max-w-md rounded-2xl p-8 shadow-2xl">
        <h1 className="text-center text-2xl font-bold tracking-tight text-foreground">
          Set a new password
        </h1>

        {recovery === null ? (
          <p className="mt-6 text-center text-xs text-muted-foreground">Checking link…</p>
        ) : !recovery ? (
          <div className="mt-6 text-center text-xs text-muted-foreground">
            <p>This reset link is invalid or has expired.</p>
            <Link to="/auth" className="mt-3 inline-block text-primary hover:underline">
              ← Back to sign in
            </Link>
          </div>
        ) : done ? (
          <div className="mt-6 text-center text-xs text-muted-foreground">
            <p>Password updated. You can sign in with your new password.</p>
            <Link to="/auth" className="mt-3 inline-block text-primary hover:underline">
              Go to sign in →
            </Link>
          </div>
        ) : (
          <>
            {error && (
              <p className="mt-4 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {error}
              </p>
            )}
            <form onSubmit={submit} className="mt-6 flex flex-col gap-3">
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="New password"
                autoComplete="new-password"
                className="h-11 w-full rounded-lg border border-input bg-input/40 px-3 text-sm text-foreground placeholder:text-muted-foreground/60 outline-none focus:border-primary/60 focus:ring-2 focus:ring-ring/40"
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex h-11 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
              >
                {busy ? "…" : "Update password"}
              </button>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
