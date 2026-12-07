# PRD 001 — Status

**State:** Done

| Step | State |
|---|---|
| split.js | ✅ |
| reference receipt fixture | ✅ |
| tests (13, `npm test`) | ✅ |
| package.json | ✅ |

## Review fixes
- Missing `receipt.tax` made taxable items `NaN` → defaults to 0.
- `extra` items marked taxable no longer take a share of receipt tax.
- Negative item total (coupon > item) now throws instead of producing negative cents.
- Fuzz test RNG switched to Park–Miller (old LCG overflowed 2^53).

## Log
- 2026-12-06 — PRD written.
- 2026-12-06 — Engine, fixture, tests done; caveman review, 3 bugs/risks fixed.
