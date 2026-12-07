# PRD 006 — Home page and many splits

## Problem
`/` opens straight into the Costco example (the app boots `demoState()` when the browser has nothing saved). There's no home, and a browser holds one receipt: starting a new one overwrites the last.

## Requirements
- `/` → **home**: what Splitly does, **Start a split**, **See an example**, and **Your splits** on this device (title, total, people, shared/local, date; newest first).
- Every split has its own id and URL `?r=<id>` from the start. It stays in this browser until **Share link** is pressed; then it syncs to the server (PRD 005 rules unchanged).
- `?demo` → the Costco example, kept separately so it never overwrites a real split. Sharing it turns it into a normal split.
- Opening `?r=<id>`: local copy shows at once; if shared, the server copy replaces it. Not found anywhere → home with a message.
- **Remove** a split from this device (two-tap; the server copy of a shared split is untouched).
- Every page has a **Splitly** link back home.
- The old single saved receipt (`splitly:v1`) moves into Your splits on first load.
- No cap on the list: evicting would delete splits that exist nowhere else.

## Acceptance
- Fresh browser on `/` shows home, not Costco.
- Start → blank split at `?r=…` in edit mode; back to home lists it; a second Start doesn't touch the first.
- Example edits never show up in Your splits until shared.
- Shared split opened on a fresh browser loads from server and appears in that browser's list.
- Existing `splitly:v1` data appears in the list after upgrade.
