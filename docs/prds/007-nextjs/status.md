# PRD 007 — Status

**State:** Done

Note: `docs/plan.md` had chosen plain HTML/JS with no framework; moved to Next.js at the owner's request.

## What moved where
- `src/split.js`, fixture → `lib/` (unchanged). `lib/ids.js`, `lib/store.js` (sanitize + localStorage, same format), `lib/receiptApi.js` (pure API logic), `lib/db.js` (cached MongoClient).
- `serve.js` → `app/api/receipts/[id]/route.js`. `index.html` + `src/app.js` → `app/` + `components/` (`Home`, `SplitApp`, `SplitView`, `EditView`, `useTwoTap`).
- Routes: `/`, `/r/[id]`, `/demo`. Old `/?r=<id>` and `/?demo` links redirect client-side (Next's `has` redirect can't match a valueless `?demo`, and carried the query along).
- Fonts self-hosted via `next/font`. Edit inputs stay uncontrolled so typing `0.` in a number field isn't eaten.

## Verified
- `npm run build` ✅ · `npm test` 22/22 incl. live Atlas.
- Headless Edge on `next start`: home + v1 migration, Start → edit (focus, validation, blocked split, duplicate, real checkbox click) → split ($21.38/$21.37), chips keep focus, uneven, payer, copy fallback, two-tap reset, share → fresh browser loads it, demo isolated, remove, unknown/bad links → home message. HTML in names renders as text. 360 px no overflow.

## Review fixes
- Header `.bar` (PRD 006) collided with the per-person `.card .bar`: progress fills were squashed to ~16% → renamed `.topbar`. "Extra" checkbox squashed by flex → `flex:none`.
- Failed share dropped edits made during the request → only sharing is undone.
- Checkboxes relied on `input` bubbling (not fired by some Safari versions) → own `onChange`.
- Effects returned `router.replace(...)` values → plain statements.
- README run steps updated.

## Deploy note
Hosting now needs a build: `npm ci && npm run build && npm start` (port via `PORT` or `-p`), or Vercel. `MONGODB_URI` from the host's env (Next also reads `.env`).

## Log
- 2026-12-06 — PRD written, migrated, verified, caveman review, 5 fixes.
