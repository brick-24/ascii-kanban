## Architecture decisions

- The ASCII ocean background is ported from stackedlol/ascii-sharks (MIT) and
  lives in `src/components/ascii-ocean/`. Keep the engine intact; theme it via
  the `.ocean-tint` / `.ocean-dim` overlays in `src/styles.css`, not by editing
  the renderer's colors.
- Board data (boards/lists/cards) and user session are stored directly in the
  browser via `localStorage` through `@/components/board/board-data` and
  `@/lib/auth` — fully client-side storage with zero external database dependencies.
- Board positions use gap-numbered `position` floats (step 1000, renumbered on
  every move) so cards and lists can be inserted between neighbors.
- Deployment target: Vercel (configured via `nitro/vite` with preset `vercel`
  in `vite.config.ts`, built using npm).
- Design system: single dark "abyssal terminal" theme defined only in
  `src/styles.css` (Geist Mono, bioluminescent cyan primary). Do not hardcode
  colors in components.

## Git workflow

- Before making any code changes in a git repository, run `git status --short --branch` and `git fetch --prune`.
- If the current branch tracks an upstream remote and is behind with a clean working tree, pull the latest changes (`git pull --ff-only`) before starting work.
- If the working tree has uncommitted changes or the branch has diverged from its upstream, stop and report the git state to the user before editing.
