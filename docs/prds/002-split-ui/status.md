# PRD 002 — Status

**State:** Done

| Step | State |
|---|---|
| index.html markup/CSS | ✅ |
| app.js render + events | ✅ |
| de-hardcode counts/footer | ✅ |
| check (headless Edge via CDP) | ✅ |

Run: `npm start` → http://localhost:5173 (ES modules need http, not file://).

## Verified
- Default: 5 × $77.87, "Adds up to $389.35", footer from `itemTotals()`.
- Chirag off membership → $63.67 / 4 × $81.42, "$17.75 each · 4 people".
- Uneven panel, ×2 badge, "Uneven split"; nobody on Pineapple → red row + "$2.99 not assigned".
- Reload keeps choices; corrupt saved weights ignored per item.
- Keyboard focus stays on the pressed control after re-render.

## Beyond prototype
- All user text HTML-escaped (receipt input in PRD 004 makes it user-controlled).
- Focus restore after re-render (prototype lost focus on every tap).
- Totals grid `auto-fit` → any person count; 2 cols at 360 px.

## Review fixes
- `serve.js`: malformed `%` URL crashed the server → 400.
- Long names: ellipsis now on a span (flex container never ellipsized).

## Log
- 2026-12-06 — PRD written.
- 2026-12-06 — Built, verified, caveman review, 2 fixes.
