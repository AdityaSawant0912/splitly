# PRD 004 — Plan

1. Switch weights storage from arrays-by-index to `{ [itemId]: { [personId]: w } }` so add/remove people is safe; update `split()` and its tests.
2. Edit mode in `index.html`: people list + item table using native inputs (`type="number" step="0.01"`, checkbox for taxable). Toggle Edit ↔ Split.
3. `src/app.js` — receipt state, save/load, stable ids (`crypto.randomUUID()`).
4. Validation inline with `aria-invalid` + message.
5. Test: hand-entered reference receipt reproduces fixture totals.

Depends on PRD 001–003.
