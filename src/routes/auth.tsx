import { createFileRoute, redirect } from "@tanstack/react-router";

// Sign-in page is disabled; redirect /auth to the project selector at /.
export const Route = createFileRoute("/auth")({
  beforeLoad: () => {
    throw redirect({ to: "/" });
  },
});

/*
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { AsciiBackground } from "@/components/ascii-ocean/AsciiBackground";
import { localAuth } from "@/lib/auth";
import { Compass } from "lucide-react";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in · Shark Board" },
      {
        name: "description",
        content: "Sign in to Shark Board — kanban boards drifting through an ASCII ocean.",
      },
      { property: "og:title", content: "Sign in · Shark Board" },
      {
        property: "og:description",
        content: "Sign in to Shark Board — kanban boards drifting through an ASCII ocean.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [forgot, setForgot] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Already signed in? Straight to the board.
  useEffect(() => {
    void localAuth.getSession().then(({ data }) => {
      if (data.session) void navigate({ to: "/board", replace: true });
    });
    const { data: sub } = localAuth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN") void navigate({ to: "/board", replace: true });
    });
    return () => sub.subscription.unsubscribe();
  }, [navigate]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (forgot) {
        await localAuth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        setNotice("Recovery link generated — proceed to reset your password.");
        setForgot(false);
        return;
      }
      if (mode === "signup") {
        await localAuth.signUp({ email, password });
        await navigate({ to: "/board", replace: true });
      } else {
        await localAuth.signInWithPassword({ email, password });
        await navigate({ to: "/board", replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function guestSignIn() {
    setBusy(true);
    setError(null);
    try {
      await localAuth.signInAsGuest();
      await navigate({ to: "/board", replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sign in as guest.");
    } finally {
      setBusy(false);
    }
  }

  const inputClass =
    "h-11 w-full rounded-lg border border-input bg-input/40 px-3 text-sm text-foreground placeholder:text-muted-foreground/60 outline-none focus:border-primary/60 focus:ring-2 focus:ring-ring/40";

  return (
    <main className="relative flex min-h-screen items-center justify-center px-4">
      <AsciiBackground />
      <div className="glass relative z-10 w-full max-w-md rounded-2xl p-8 shadow-2xl">
        <div className="mb-2 flex items-center justify-center gap-2 text-primary">
          <Compass className="h-5 w-5 animate-pulse" />
          <span className="text-xs font-mono tracking-widest uppercase">abyssal auth</span>
        </div>
        <h1 className="text-center text-2xl font-bold tracking-tight text-foreground">
          {forgot ? "Reset your password" : mode === "signin" ? "Welcome back" : "Join the ocean"}
        </h1>
        <p className="mt-2 text-center text-xs text-muted-foreground">
          {forgot
            ? "Enter your email to set a new password."
            : mode === "signin"
              ? "Sign in to your Shark Board local board"
              : "Create an account stored locally in your browser"}
        </p>

        {notice && (
          <p className="mt-4 rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-xs text-primary">
            {notice}
          </p>
        )}
        {error && (
          <p className="mt-4 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </p>
        )}

        <form onSubmit={submit} className="mt-6 flex flex-col gap-3">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@sea.dev"
            className={inputClass}
            autoComplete="email"
          />
          {!forgot && (
            <input
              type="password"
              required
              minLength={4}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              className={inputClass}
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
            />
          )}
          <button
            type="submit"
            disabled={busy}
            className="inline-flex h-11 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
          >
            {busy ? "…" : forgot ? "Reset password" : mode === "signin" ? "Sign in" : "Create account"}
          </button>
        </form>

        {!forgot && (
          <>
            <div className="my-5 flex items-center gap-3 text-[10px] uppercase tracking-widest text-muted-foreground/70">
              <span className="h-px flex-1 bg-border" /> or <span className="h-px flex-1 bg-border" />
            </div>
            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={guestSignIn}
                disabled={busy}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-border bg-secondary/60 text-sm font-medium text-foreground transition-colors hover:bg-secondary disabled:opacity-50"
              >
                Dive in as Guest
              </button>
            </div>

            <div className="mt-6 flex items-center justify-between text-xs text-muted-foreground">
              <button
                type="button"
                onClick={() => setForgot(true)}
                className="hover:text-foreground"
              >
                Forgot password?
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode(mode === "signin" ? "signup" : "signin");
                  setError(null);
                  setNotice(null);
                }}
                className="text-primary hover:underline"
              >
                {mode === "signin" ? "Create an account" : "I have an account"}
              </button>
            </div>
          </>
        )}
        {forgot && (
          <div className="mt-4 text-center text-xs text-muted-foreground">
            <button
              type="button"
              onClick={() => setForgot(false)}
              className="hover:text-foreground"
            >
              ← Back to sign in
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
*/
