# PRD 005 — Status

**State:** Done. Verified live against MongoDB Atlas (db `splitly`, collection `receipts`).

| Step | State |
|---|---|
| mongodb dep | ✅ |
| serve.js handler + API | ✅ |
| api tests (fake + live) | ✅ |
| client share/load/sync | ✅ |
| two-profile check | ✅ in-memory and live Atlas |

## Verified
- API (fake DB): PUT/GET round-trip; bad id, bad JSON, wrong shape, `$where` body → 400; 300 KB → 413; DELETE → 405; no DB → 503.
- Static: `/.env`, `/.git/config`, `/node_modules/*` → 404 (the old dev server served `.env`).
- Browser: A shares → `?r=<22 chars>` + link copied; A edits → "Saved"; fresh browser B opens link → sees A's split ($63.67); B edits → A reloads and sees it. Unknown id → message, local copy kept. New receipt drops the share. No DB → clear error, no link.
- Server with unreachable DB still serves the app; API fails in ≤5 s with 500.

- Live: `npm test` 22/22 incl. Atlas round-trip. Real server + headless browser: share, A edit, B open/edit, A sees B; doc in Atlas held both edits; test doc deleted.

## Review fixes
- URI with trailing slash (`.../splitly/`) made the driver use db `splitly/` ("Invalid namespace") → slash stripped in `receiptsCollection()`, shared by server and test.
- Boot crashed when MongoDB was unreachable → connects in background, 5 s per-request timeout.
- Concurrent debounced PUTs could land out of order → pushes chained.
- Opening a shared receipt re-uploaded it (could clobber a newer edit) → local save only.
- Bootstrap code was misplaced inside `loadShared` → moved to module end.
- `handler()` compared paths against an unresolved root (403 for non-native paths) → `resolve(root)`.
- Shared receipt reopened without `?r=` → URL restored.

## Known, skipped
- No rate limit or quota on PUT: anyone can create 256 KB docs. Fine for a house-share; add before going public.
- Last write wins; others refresh to see changes.

## Log
- 2026-12-06 — PRD written, built, reviewed; live DB blocked on URI.
- 2026-12-06 — URI fixed; trailing-slash db name bug fixed; verified live.
