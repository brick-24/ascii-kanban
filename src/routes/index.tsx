import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AsciiBackground } from "@/components/ascii-ocean/AsciiBackground";
import { localAuth } from "@/lib/auth";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Sharkrello — kanban in an ASCII ocean" },
      {
        name: "description",
        content:
          "A Trello-style kanban board drifting through a living ocean of ASCII sharks and fish.",
      },
      { property: "og:title", content: "Sharkrello — kanban in an ASCII ocean" },
      {
        property: "og:description",
        content: "A Trello-style kanban board drifting through a living ocean of ASCII sharks.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    void localAuth.getSession().then(({ data }) => setSignedIn(!!data.session));
  }, []);

  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center px-4">
      <AsciiBackground />
      <div className="glass relative z-10 max-w-xl rounded-2xl px-8 py-10 text-center shadow-2xl">
        <p className="text-xs uppercase tracking-[0.35em] text-primary">{'> systems: online_'}</p>
        <h1 className="mt-4 text-5xl font-bold tracking-tight text-foreground sm:text-6xl">
          Sharkrello
        </h1>
        <p className="mt-4 text-sm leading-relaxed text-muted-foreground sm:text-base">
          Kanban boards, drifting through a living ocean of ASCII sharks.
          Drag cards between lists, dive into details, keep the current moving.
        </p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          {signedIn ? (
            <Link
              to="/board"
              className="inline-flex h-11 w-full items-center justify-center rounded-lg bg-primary px-6 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 sm:w-auto"
            >
              Open your board
            </Link>
          ) : (
            <Link
              to="/auth"
              className="inline-flex h-11 w-full items-center justify-center rounded-lg bg-primary px-6 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 sm:w-auto"
            >
              Dive in — sign in
            </Link>
          )}
        </div>
      </div>
      <p className="relative z-10 mt-6 text-[11px] text-muted-foreground/70">
        ASCII ocean adapted from{" "}
        <a
          href="https://github.com/stackedlol/ascii-sharks"
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-2 hover:text-foreground"
        >
          stackedlol/ascii-sharks
        </a>{" "}
        (MIT)
      </p>
    </main>
  );
}
