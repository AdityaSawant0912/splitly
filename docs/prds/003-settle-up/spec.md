# PRD 003 — Settle up & share

## Problem
Knowing your share isn't enough; the group needs who-pays-whom and a message to drop in the chat.

## Requirements
- **Paid by** `<select>` of people; saved with the rest of the state.
- Owes list: "*Name* owes *Payer* $X" for each non-payer with a non-zero amount; else "Nobody owes *Payer* anything".
- **Copy summary** builds plain text:
  ```
  <Title> split — total $T (paid by P)

  Name: $X[ (paid)]
    Item, Item (1/2), Item (2/3)
  ...
  [Unassigned: $U]

  Settle up:
  Name → Payer: $X
  ```
  Copies via `navigator.clipboard`; status "Copied — paste it in the group chat." On failure, show read-only textarea with text pre-selected + "Copy was blocked here, so select the text below and copy it."
- **Reset**: first tap arms ("Tap again to reset", 3 s), second tap resets weights to default, closes Uneven panels, keeps payer, status "Back to everyone sharing everything."
- Status messages in `role="status"`.

## Acceptance
- Summary text for the reference receipt with default weights matches the prototype output byte-for-byte (title aside).
- Clipboard blocked → fallback textarea appears.
- Reset needs two taps within 3 s.

## Out of scope
Payment links (Venmo, etc.), multiple payers.
