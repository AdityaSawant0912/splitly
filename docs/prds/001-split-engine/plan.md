# PRD 001 — Plan

1. `src/split.js` — ES module exporting `itemTotals`, `defaultWeights`, `split`, `money` (`n => "$" + n.toFixed(2)`). Port logic from `docs/prototype.html` `calc()`; replace hardcoded `5`, `TOTAL`, `TAXBASE` with values derived from the receipt.
2. `src/receipts/costco-1206.js` — reference receipt as data (fixture + default demo).
3. `test/split.test.js` — `node:test` + `node:assert` covering every acceptance line in spec.md.
4. `package.json` — `"type": "module"`, `"test": "node --test"`. No dependencies.

Done when `npm test` is green.
