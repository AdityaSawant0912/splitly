# PRD 010 — Status

**State:** Done

## Verification
- `npm test`: 22 pass. Timeline wording per change type (move, remove, reweigh, price, taxable, payer, rename, add/remove person, reset collapsed to one line, finished, no-op → no entry); entries carry time, version and channel; create without `defaultShares` leaves every item unassigned with the hint; MCP trims history to 20; live Atlas round-trip with history.
- Browser (headless Edge, `next start` + Atlas): `/new` flags an unreadable line, reads the taxable flag, creates (`createdVia: web`) and opens `/s/{id}`; tap → "Tomatoes: removed Aditya"; Mark finished → "Finished <local time>"; next tap tagged "after finish"; tooltip shows UTC; `/s/demo` updates its timeline in memory and sends nothing; home lists the new split; old `/r/...` and `/demo` redirect home; no console errors; no horizontal scroll at 375 px.
- Test splits removed from Atlas by id. Production splits left untouched.

## Review (caveman) — fixed
- MCP results carried up to 500 history entries → last 20 plus `historyTruncated`.
- `/new` made "Arya, arya" two people, then `paidBy` was ambiguous → names deduped ignoring case.

## Known
- `via` is informational: any client can send `x-splitly-via: web`.
- Old `/r` share links now land on the home page. Their data is still in the `receipts` collection, unused.
- Splits created before this change have no history until their next edit.
