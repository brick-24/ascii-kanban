# Shark Board

A Kanban board drifting through a living ocean of ASCII sharks, rays, and fish.

All board data (boards, lists, cards) and user sessions run entirely in browser `localStorage` — zero external database dependencies required.

## Features

- **Drifting ASCII Ocean**: Ambient ASCII background simulation ported from `stackedlol/ascii-sharks` (MIT).
- **Abyssal Terminal Design**: Single dark theme styled with Geist Mono and bioluminescent cyan highlights.
- **Drag-and-Drop Kanban**:
  - Drag and drop cards within and across lists via `@dnd-kit`.
  - Reorder entire lists horizontally.
  - Gap-numbered positioning (step 1000) for smooth inserts.
  - Card detail modal for descriptions and card management.
  - Editable board and list titles.
- **Browser-Only Storage**: All changes persist locally in `localStorage` across reloads.
- **Vercel Ready**: Preconfigured with `nitro/vite` for 1-click deployment on Vercel.

## Development

Requires Node.js 18+ and npm.

```sh
# Install dependencies
npm install

# Start development server
npm run dev

# Run tests
npm test

# Build for production (Vercel Build Output API v3)
npm run build
```

## Deployment to Vercel

1. Push this repository to GitHub, GitLab, or Bitbucket.
2. Import the project in Vercel.
3. Vercel automatically detects the Vite + Nitro configuration and deploys it using standard npm commands.
