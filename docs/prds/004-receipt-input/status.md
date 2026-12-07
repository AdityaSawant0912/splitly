# PRD 004 — Status

**State:** Done

| Step | State |
|---|---|
| weights keyed by id | ✅ |
| edit mode UI | ✅ |
| receipt save/load | ✅ |
| validation | ✅ |
| reference re-entry test | ✅ |

## Verified (headless Edge + `npm test`, 19 tests)
- Remove Arya in edit → split: $89.18 / $100.06 / $100.06 / $100.05 (Chirag off Tide Pods kept), still $389.35.
- New receipt (two-tap) → 3 errors shown; coupon > price flagged inline; Split blocked with focus on first bad field.
- Valid hand-typed receipt → totals, implied tax rate, split, persists across reload.
- Name `<img onerror>` rendered as text. Corrupt storage → demo. Bad colour → palette. `null` tax → edit mode with error.
- 360 px: no horizontal scroll in split or edit view.

## Decisions
- Weights `{ itemId: { personId: shares } }`; missing = 1 share. New people join every item; removed ids ignored.
- Storage key `splitly:v1` holds receipt + weights + payer id + mode. Everything rebuilt through `sanitize()` on load.
- IDs from `Date.now()+Math.random()`, not `crypto.randomUUID` (missing on plain-http LAN hosts).

## Review fixes
- "Load demo receipt" wiped a typed receipt in one tap → two-tap confirm.
- Deposit/coupon `0` now shown blank, same as the demo.

## Known, skipped
- Old `splitly:costco-1206` key from PRD 002/003 builds is orphaned (pre-release, no users).

## Log
- 2026-12-06 — PRD written.
- 2026-12-06 — Built, verified, caveman review, 2 fixes.
