# PRD 002 — Plan

1. `index.html` — markup + CSS lifted from `docs/prototype.html`; header/lede text from receipt.
2. `src/app.js` — state `{ weights }`, `render()` = `renderItems()` + `renderTotals()` + `save()`. One delegated click handler on the items list (port from prototype).
3. Replace hardcoded `[1,1,1,1,1]` / `5` / footer values with `receipt.people.length` and `itemTotals()`.
4. Manual check in browser at 360 px and desktop, light + dark, keyboard-only.

Depends on PRD 001.
