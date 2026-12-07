# PRD 005 — Status

**State:** Built and verified against an in-memory DB. **Live MongoDB blocked:** the Atlas host in `.env` doesn't resolve (`querySrv ENOTFOUND _mongodb._tcp.cluster0.<id>.mongodb.net`, also NXDOMAIN on 8.8.8.8 and 1.1.1.1). Fix the URI host, then `npm test` runs the live round-trip.

| Step | State |
|---|---|
| mongodb dep | ✅ |
| serve.js handler + API | ✅ |
| api tests (fake + live) | ✅ fake · ⛔ live (DNS) |
| client share/load/sync | ✅ |
| two-profile check | ✅ (in-memory DB) |

## Verified
- API (fake DB): PUT/GET round-trip; bad id, bad JSON, wrong shape, `$where` body → 400; 300 KB → 413; DELETE → 405; no DB → 503.
- Static: `/.env`, `/.git/config`, `/node_modules/*` → 404 (the old dev server served `.env`).
- Browser: A shares → `?r=<22 chars>` + link copied; A edits → "Saved"; fresh browser B opens link → sees A's split ($63.67); B edits → A reloads and sees it. Unknown id → message, local copy kept. New receipt drops the share. No DB → clear error, no link.
- Server with unreachable DB still serves the app; API fails in ≤5 s with 500.

## Review fixes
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
