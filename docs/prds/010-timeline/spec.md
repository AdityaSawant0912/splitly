# PRD 010 — Edit timeline, Mark finished, one split page

## Asked for
- A timeline of what changed, e.g. "Tomatoes: moved from Aditya to Chirag", shown in local time and stored in UTC.
- A "Mark finished" button that only adds a timeline entry; later edits still save, so others can audit them.
- Remove the old local-first `/r` editor and its duplicate components; the demo reuses the split page (`/s/demo`).
- Splits created by the API or MCP assume nothing about who shares what.

## Design
- `split.history`: `{at (UTC), version, via: web | mcp | api, changes: [string]}`, oldest first, last 500 kept. Lines come from diffing the split before and after each write (`lib/history.js`), so taps, agent ops and API calls read the same. A write with no visible change adds no entry. `via` comes from the channel (the page sends `x-splitly-via: web`); there are no accounts, so no names.
- `mark_finished` op sets `finishedAt` and logs "Marked finished". The page shows "Finished <time>", and entries after the latest finish are tagged "after finish".
- Create takes `defaultShares: "none" | "everyone"`, default `"none"`: items without `shares` start with nobody on them, and an `unassigned` check tells the agent to assign them. `add_item` still defaults to everyone. The `/new` form sends `"everyone"` unless the box is unticked.
- `/new`: title, names, items pasted one per line ("Tide Pods 29.99 A"; A/T/Y = taxable), a table for taxable and fee, optional tax, payer → `POST /api/splits` → `/s/{id}`.
- `/s/demo`: the Costco fixture, built per request and edited in memory with the same engine and timeline; nothing is sent.
- Home: Start a split → `/new`, See an example → `/s/demo`, "Your splits" lists `/s` splits opened on this device (`lib/recent.js`).
- MCP results include only the last 20 history entries (`historyTruncated: true` when cut).

## Removed
`/r/[id]`, `/demo`, `/api/receipts`, `SplitApp`, `SplitView`, `EditView`, `lib/split.js`, `lib/store.js`, `lib/ids.js`, `lib/receiptApi.js`, the old fixture, their tests and CSS. Old `/r/...` and `/demo` links redirect home; old localStorage keys are cleared on the home page.
