# Splitly — Plan

Source: the "Costco Receipt Split" prototype (artifact `X5CbkzDw2gdLmYPsB9z7EC`), kept verbatim at [`prototype.html`](prototype.html). This doc restates it as the product plan.

## What it is

A house-share money tool: one person pays a shared shopping receipt, Splitly works out exactly what each housemate owes, to the cent.

- **Voice:** practical, friendly, exact to the cent.
- **Idea:** the till receipt itself, each line stamped with who shares it.
- **Picture:** live per-person totals on top, the receipt strip below with tap chips.
- **Colour & type:** thermal white + ink, receipt-edge teal; one colour per housemate. Inter Tight for text, DM Mono for figures. Light/dark via `light-dark()`.
- **Layout:** one column — totals grid, settle-up bar, receipt list.

## Rules of the split

1. Every item starts shared equally by everyone.
2. Tap a name chip to take a person off (or back on) an item. **All** resets the item to everyone.
3. **Uneven** opens per-person share steppers (0–9) — e.g. 2 shares vs 1.
4. Tax and bottle deposits stay with the item they belong to. Coupons reduce the item they apply to.
5. Tax is charged on taxable items (marked `A` on the receipt) at full price, *before* coupons. Each taxable item gets `price × receiptTax / taxableBase`, so item taxes sum exactly to the receipt tax.
6. Extra fees not on the receipt (e.g. the $71 membership) are added as their own item, shared like any other.
7. Item total = `price + deposit − coupon + tax`.
8. A person's share of an item = `itemTotal × theirShares / totalShares`.
9. An item nobody is on is **unassigned**: highlighted red, excluded from totals, and the check line says how much is unassigned.
10. **Exact cents:** per-person amounts are floored to cents, then leftover cents go to the people with the largest remainders (largest-remainder method), so totals always add up to the exact assigned amount.

## Screens / parts

### Totals
- One card per person: colour stripe, name, amount, item count, bar relative to the largest share.
- Check line: green "Adds up to $X" or red "$Y not assigned to anyone · Assigned $A of $T".

### Settle up
- **Paid by** select.
- List: "*Name* owes *Payer* $X" for everyone else with a non-zero amount, or "Nobody owes *Payer* anything".
- **Copy summary** → plain text for the group chat: per-person amount + their item list (with fractions like `(1/2)` or `(2/3)`), unassigned amount if any, settle-up lines. If the clipboard is blocked, show the text in a read-only textarea to copy by hand.
- **Reset** → two-tap confirm (3 s window), back to everyone sharing everything; keeps the payer.

### Receipt
- Header: item count + grand total.
- Each row: name, item total; breakdown (`$price −$coupon +$deposit +$tax`); per-head note ("$X each · all 5", "$X each · 3 people", "Uneven split", "Nobody assigned"); person chips; All / Uneven tools; stepper grid when Uneven is open.
- Footer: subtotal, tax, receipt total, extra fees, grand total.

### Persistence
- Choices (weights per item + payer) saved to `localStorage` in this browser only. Bad/old saved data is ignored per item.

## The reference receipt (Costco, 5 people)

People: Chirag, Aditya, Mayuresh, Chinmay, Arya. Default payer: Aditya.

| Item | Price | Taxable | Deposit | Coupon |
|---|---:|:-:|---:|---:|
| NV Protein | 14.99 | | | |
| KS Belgian Chocolate | 19.99 | A | | |
| Street Tacos | 16.03 | | | |
| KS Shortbread | 24.99 | | | |
| KS Shortbread | 24.99 | | | |
| Tide Pods | 29.99 | A | | |
| Pineapple | 2.99 | | | |
| KS Sangria | 7.49 | A | 0.05 | |
| KS 4 gal trash bags | 11.49 | A | | |
| Tiramisu | 10.79 | | | |
| KS Paneer ×4 (separate lines) | 6.99 each | | | |
| Monster Ultra | 43.99 | A | 1.20 | |
| Red Bull | 42.29 | A | 1.20 | |
| Ghost Energy | 27.99 | A | 0.90 | 7.00 |
| Membership fee (added) | 71.00 | | | |

Subtotal $302.32 · Tax $16.03 (8.75% of taxable base $183.23) · Receipt $318.35 · Membership $71.00 · **Grand total $389.35**.

These figures are the acceptance fixture for the split engine.

## Accessibility & quality bar
- Tap targets ≥ 38–44 px; visible `:focus-visible` outline.
- Chips use `aria-pressed`; Uneven uses `aria-expanded`; steppers have `aria-label`s; status messages in `role="status"`.
- Respects `prefers-reduced-motion`.
- Works at 360 px wide (totals grid drops to 2 columns).

## What changes from the prototype

The prototype hardcodes one receipt and five people. Splitly generalises it:

| PRD | Scope |
|---|---|
| [001 — Split engine](prds/001-split-engine/spec.md) | Pure, tested money math: item totals, tax allocation, weighted shares, exact-cent rounding. |
| [002 — Split UI](prds/002-split-ui/spec.md) | The prototype screen driven by data instead of hardcoded constants: totals, receipt rows, chips, uneven steppers, persistence. |
| [003 — Settle up & share](prds/003-settle-up/spec.md) | Payer, who-owes-whom, copy summary, reset. |
| [004 — Receipt input](prds/004-receipt-input/spec.md) | Enter your own receipt: people, items, taxable flags, deposits, coupons, tax, extra fees. |

Order: 001 → 002 → 003 → 004. 001–003 reproduce the prototype on the reference receipt; 004 makes it usable for any receipt.

## Stack
Next.js (App Router) + React; MongoDB for shared links (PRD 005). Engine is a dependency-free module tested with `node --test`. (Originally plain HTML/JS with no build step; moved to Next.js in PRD 007.) PRD 008 adds the agent API from the owner's original build plan: server-held splits at `/s/{id}`, `/api/splits` with named patch ops and receipt checks, `/openapi.json` and `/llms.txt`.

## Out of scope (for now)
Accounts, sync between devices, OCR of receipt photos, multiple receipts / running balances, payment integrations, currencies other than one per receipt.
