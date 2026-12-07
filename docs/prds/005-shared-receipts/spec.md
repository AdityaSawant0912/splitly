# PRD 005 — Shared receipts (MongoDB)

## Problem
Everything lives in one browser. Housemates can't open the same split on their own phones; the payer has to paste a text summary.

## Goal
One tap gives a link. Anyone with the link sees and edits the same receipt and split, stored in MongoDB.

## Requirements
- **Share link** button (settle-up bar). First tap: give the receipt a share id, save it to the server, put `?r=<id>` in the URL, copy the link (same clipboard fallback as Copy summary).
- Opening `?r=<id>` loads that receipt from the server (overrides local copy). Unknown id → message, local copy kept.
- While shared, every change saves to the server (debounced ~0.5 s) and to localStorage. Status shows "Saved" / "Not saved — check your connection".
- Last write wins. No live push; others refresh to see changes.
- Without `MONGODB_URI` the app still works local-only; Share shows an error.

## API
- `GET /api/receipts/:id` → `200 { data, updatedAt }` | `404`
- `PUT /api/receipts/:id` body = state JSON → `204`
- `id`: 22–64 chars `[A-Za-z0-9_-]`, made with `crypto.getRandomValues` (128 bits). The link *is* the key: unguessable, no accounts.
- Body ≤ 256 KB, must be a JSON object with `receipt.people[]` and `receipt.items[]`, else `400`. Stored as a JSON string (no Mongo operator/key injection). Client sanitizes on load as before.
- DB unavailable → `503`.

## Acceptance
- PUT then GET round-trips the exact state.
- Bad id, oversize or malformed body → 400; unknown id → 404.
- Two browser profiles: A shares, B opens link and sees A's split; B changes a chip, A refreshes and sees it.

## Out of scope
Accounts, permissions (view-only links), live sync, conflict merging, deleting shared receipts, listing receipts.
