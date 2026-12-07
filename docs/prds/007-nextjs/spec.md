# PRD 007 — Move to Next.js

## Why
The owner wants Splitly as a Next.js app (the original plan chose plain HTML/JS with a tiny Node server). Same product, framework the team will grow on.

## Requirements
- Next.js (App Router), React, JavaScript. Same look, same behaviour as PRDs 001–006.
- Routes: `/` home · `/r/[id]` a split · `/demo` the example · `GET|PUT /api/receipts/[id]`.
- Old links keep working: `/?r=<id>` → `/r/<id>`, `/?demo` → `/demo`.
- Engine (`split.js`) unchanged and still tested with `node --test`.
- API logic testable without Next (pure function + injectable collection); same checks as PRD 005 (id, size, shape, stored as string).
- MongoDB client reused across requests/hot reloads; app still renders if the DB is down.
- Fonts self-hosted via `next/font` (no Google CDN request).
- Local storage format unchanged, so existing splits survive the move.

## Acceptance
- `npm run build` passes; `npm test` passes (engine + API incl. live Atlas).
- Headless browser: home, start split, edit → split, chips/uneven/reset, copy fallback, share, open shared on fresh browser, demo, remove, old `?r=` link redirects.

## Out of scope
TypeScript, Tailwind, server-side rendering of split data (splits stay client-rendered: local-first).
