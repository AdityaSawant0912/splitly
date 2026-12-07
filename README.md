# Splitly

Split a shared shopping receipt between housemates, exact to the cent.

- Run: `npm install`, then `npm run dev` → http://localhost:3000. Production: `npm run build && npm start`. Set `MONGODB_URI` in `.env` for share links (see `.env.example`).
- Plan: [docs/plan.md](docs/plan.md)
- Original prototype: [docs/prototype.html](docs/prototype.html)
- Stack: Next.js (App Router) + React, MongoDB, Zod. Split maths in [lib/calc.js](lib/calc.js), ops in [lib/patch.js](lib/patch.js), timeline in [lib/history.js](lib/history.js).
- Pages: `/` home, `/new` start a split, `/s/{id}` a split (live, with timeline and Mark finished), `/s/demo` example.
- MCP: `https://splitly.adityasawant.dev/api/mcp` (Streamable HTTP, no auth). Tools: `create_split`, `get_split`, `patch_split`, `get_split_summary`.
- Agents: [/llms.txt](https://splitly.adityasawant.dev/llms.txt) and [/openapi.json](https://splitly.adityasawant.dev/openapi.json). REST: `POST /api/splits`, `GET|PATCH /api/splits/{id}`, `GET /api/splits/{id}/summary`; people open `/s/{id}`.
- Original build plan (agent-first): [claude.ai doc](https://claude.ai/artifact/X5CbkzDw2gdLmYPsB9z7EC). Gaps still open: inline item editing on `/s/{id}`, OG image.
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
| [008 Agent API, OpenAPI, llms.txt](docs/prds/008-agent-api/status.md) | Done |
| [009 MCP server](docs/prds/009-mcp/status.md) | Done |
| [010 Timeline, Mark finished, one split page](docs/prds/010-timeline/status.md) | Done |

002–007 built the local-first `/r` editor; PRD 010 removed it in favour of the server-held `/s` page.
