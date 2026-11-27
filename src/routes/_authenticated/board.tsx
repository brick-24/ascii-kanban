import { createFileRoute } from "@tanstack/react-router";
import { AsciiBackground } from "@/components/ascii-ocean/AsciiBackground";
import { Board } from "@/components/board/Board";

export const Route = createFileRoute("/_authenticated/board")({
  head: () => ({
    meta: [
      { title: "Board · Shark Board" },
      {
        name: "description",
        content: "Your Shark Board kanban board, drifting through an ASCII ocean.",
      },
      { property: "og:title", content: "Board · Shark Board" },
      {
        property: "og:description",
        content: "Your Shark Board kanban board, drifting through an ASCII ocean.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: BoardPage,
});

function BoardPage() {
  return (
    <>
      <AsciiBackground dim />
      <Board />
    </>
  );
}
