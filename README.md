# Splitly

Split a shared shopping receipt between housemates, exact to the cent.

- Run: `npm install`, then `npm run dev` → http://localhost:3000. Production: `npm run build && npm start`. Set `MONGODB_URI` in `.env` for share links (see `.env.example`).
- Plan: [docs/plan.md](docs/plan.md)
- Original prototype: [docs/prototype.html](docs/prototype.html)
- Stack: Next.js (App Router) + React, MongoDB for shared links. Split maths in [lib/split.js](lib/split.js).
- Tests: `npm test` (Node 20.9+; live MongoDB test runs when `MONGODB_URI` is set)
- PRDs: [docs/prds/](docs/prds/) — each has `spec.md`, `plan.md`, `status.md`

| PRD | Status |
|---|---|
| [001 Split engine](docs/prds/001-split-engine/status.md) | Done |
| [002 Split UI](docs/prds/002-split-ui/status.md) | Done |
| [003 Settle up & share](docs/prds/003-settle-up/status.md) | Done |
| [004 Receipt input](docs/prds/004-receipt-input/status.md) | Done |
| [005 Shared receipts](docs/prds/005-shared-receipts/status.md) | Done |
| [006 Home page](docs/prds/006-home/status.md) | Done |
| [007 Next.js](docs/prds/007-nextjs/status.md) | Done |
