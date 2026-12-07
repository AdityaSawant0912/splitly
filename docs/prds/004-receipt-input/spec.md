# PRD 004 — Receipt input

## Problem
Every new shop means editing code. Housemates need to type in their own receipt.

## Goal
Create and edit a receipt in the browser, then split it with PRD 002/003.

## Requirements
- **People:** add / rename / remove; colour auto-assigned from a fixed palette.
- **Items:** add / edit / remove / duplicate rows — name, price, taxable toggle, deposit, coupon.
- **Tax:** enter receipt tax amount (dollars, as printed). Show the implied rate (`tax / taxBase`) as a sanity check.
- **Extra fees:** items marked `extra` (e.g. membership), listed separately in the footer.
- **Check:** show computed receipt total so the user can match it to the paper receipt.
- Receipt saved to `localStorage`; the reference Costco receipt available as a demo.
- Removing a person or item drops their weights cleanly (no stale/misaligned arrays).
- Input validation: prices ≥ 0, coupon ≤ price, tax ≥ 0; invalid fields flagged inline, not silently coerced.

## Acceptance
- Re-entering the reference receipt by hand reproduces grand total $389.35 and identical splits.
- Removing a person mid-split keeps everyone else's weights intact.
- Reload restores the receipt and its split.

## Out of scope
OCR / photo import, multiple saved receipts, sharing a receipt by link.
