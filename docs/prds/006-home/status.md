# PRD 006 — Status

**State:** Done

Cause of Costco on `/`: with nothing saved, the app booted `demoState()`; there was no home and one receipt per browser.

## Verified (headless Edge, live server + Atlas)
- Fresh `/` → home ("Splitly"), not Costco. Old `splitly:v1` save shows in Your splits; key removed.
- Start → blank split at `?r=<22 chars>` in edit mode; listed on home; second Start leaves the first alone.
- `?demo` → Costco; edits there never appear in Your splits.
- Remove: two taps, list updates, focus moves to next Remove.
- Share → "Saved", note switches to "Saved online…"; fresh browser opens the link → loads from server, appears in its list as Shared.
- Unknown id → home "Couldn't find that split…"; malformed `?r=` → "That link doesn't look right."
- Tampered `splitly:recent` (HTML in fields) renders as text.
- 360 px and 1200 px: no horizontal scroll.
- `npm test` 22/22.

## Review fixes
- 30-item cap deleted the local copy of the oldest split (unshared = lost) → no cap.
- `readRecent()` passed `people` raw into `innerHTML` → all fields normalized.

## Known, skipped
- Shared split edited offline, then reopened online: server copy wins over unsynced local edits (pagehide flush covers normal tab close).
- An untouched example saved under `splitly:v1` migrates as a split called "Costco".

## Log
- 2026-12-06 — PRD written, built, verified, caveman review, 2 fixes.
