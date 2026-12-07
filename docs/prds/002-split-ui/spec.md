# PRD 002 — Split UI

## Problem
The prototype screen works but is welded to one receipt and five people.

## Goal
Same screen, same look, rendered from a receipt object via the PRD 001 engine.

## Requirements
- **Totals:** one card per person (colour stripe, name, amount, item count, bar scaled to the max). Grid fits any person count; 2 columns under 640 px.
- **Check line:** "Adds up to $X" (ok) or "$Y not assigned to anyone · Assigned $A of $T" (warn).
- **Receipt rows:** name, total, breakdown (price, −coupon, +deposit, +tax), per-head note, person chips (`aria-pressed`), **All**, **Uneven** (`aria-expanded`) with 0–9 steppers (`aria-label` per button). Unassigned rows tinted warn.
- **Footer:** subtotal, tax, receipt total, each extra fee, grand total — computed, not hardcoded.
- **Persistence:** weights saved to `localStorage` under a key per receipt. Saved weights ignored per item if shape doesn't match.
- Visual design, tokens, fonts and a11y bar exactly as docs/plan.md / prototype.

## Acceptance
- Loading the reference receipt shows the same numbers as the prototype for the same taps.
- Works with 2 people and with 8 people without layout breakage at 360 px.
- Keyboard-only: every control reachable and operable, focus visible.
- Reload keeps choices.

## Out of scope
Payer / settle-up (PRD 003), editing the receipt (PRD 004).
