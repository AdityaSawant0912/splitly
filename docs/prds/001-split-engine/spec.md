# PRD 001 — Split engine

## Problem
The prototype's money math lives inline with DOM code and hardcodes 5 people and one receipt. It can't be tested or reused.

## Goal
A pure, dependency-free module that turns a receipt + share weights into exact per-person amounts.

## Inputs
```js
receipt = {
  people: [{ id, name, color }],             // 1..n
  tax: 16.03,                                // receipt tax, dollars
  items: [{ id, name, price, taxable?, deposit?, coupon?, extra? }]
  // extra: true = not on the till receipt (e.g. membership fee)
}
weights = { [itemId]: { [personId]: int >= 0 } }   // missing = 1 share (changed in PRD 004; was arrays)
```

## Rules
- `taxBase` = sum of `price` over taxable items (before coupons).
- Item tax = `price × tax / taxBase` for taxable items, else 0.
- Item total = `price + deposit − coupon + tax`.
- Person share of an item = `total × w[k] / sum(w)`.
- `sum(w) = 0` → item is unassigned.
- Per-person cents: floor each exact amount, then hand leftover cents to the largest remainders (only to people with a non-zero exact amount) until the sum equals `round(assignedTotal × 100)`.
- Item labels per person: no suffix if they're the only one on it; `(1/n)` when all assigned people have equal weight; otherwise `(x/sum)`.

## Outputs
- `itemTotals(receipt)` → items with `tax` and `total`, plus `subtotal`, `tax`, `receiptTotal`, `extras`, `grandTotal`.
- `split(receipt, weights)` → `{ cents: int[], counts: int[], labels: string[][], unassigned: number }`.
- `defaultWeights(receipt)` → everyone weight 1 on every item.

## Acceptance
- Reference receipt (docs/plan.md): subtotal 302.32, tax 16.03, receipt 318.35, grand total 389.35.
- Item taxes sum to receipt tax within 0.5¢.
- Default weights: person cents sum to exactly 38935.
- Any weights: person cents sum to exactly `round((grand − unassigned) × 100)`.
- One person removed from an item → that item split among the rest.
- All weights 0 on an item → `unassigned` equals its total.

## Out of scope
Currency formatting beyond `$x.xx`, multiple tax rates per receipt.
