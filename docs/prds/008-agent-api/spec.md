# PRD 008 — Agent API, OpenAPI and llms.txt

Source: the owner's "Splitly — Build Plan" doc (sections Data model, Calculation rules, REST API and OpenAPI, Patch format, llms.txt, Security). This PRD implements those sections as written, except where noted.

## Goal
An agent with only `/llms.txt` creates a correct split from a receipt in one call, gets checks back to fix its own parsing, and edits it later with named operations. People open the returned `/s/{id}` URL and tap to adjust.

## Scope
- Data model: one `splits` document per split, integer cents, `members[]` with slug ids + colours, `items[]` with `kind`, `priceCents`, `discountCents`, `depositCents`, `taxable`, `shares` (missing key = 0), `tax` (`allocate` | `rate` | `none`, `pre_discount` | `post_discount`), `receipt` figures, `paidBy`, `version`, `expiresAt` (+180 days, TTL index).
- `computeSplit` (pure, shared by server and page): largest-remainder everywhere, per-person rounded once to `grand − unassigned`, settle-up, checks (`subtotal_mismatch`, `tax_mismatch`, `total_mismatch`, `item_count_mismatch`, `unassigned`, `tax_no_taxable_items`).
- `applyOps` (pure): `set_members`, `set_shares`, `share_all`, `add_item`, `update_item`, `remove_item`, `add_member`, `rename_member`, `remove_member`, `set_tax`, `set_meta`, `reset_shares`; atomic; selectors `ids` | `nameContains` | `all`; member refs by id or name.
- REST: `POST /api/splits`, `GET /api/splits/{id}` (`?sinceVersion` → 304), `PATCH /api/splits/{id}` (`ifVersion` → 409), `GET /api/splits/{id}/summary` (text/plain). Open CORS, one error shape, limits (64 KB, 200 items, 20 members, field lengths, weights 0–99), per-IP rate limits (30 creates / 600 patches / 1,200 reads per hour).
- `/openapi.json` (OpenAPI 3.1) generated from the Zod schemas. `/llms.txt` and `/llms-full.txt` from `content/llms.md` with the live `APP_URL` and op list.
- `/s/{id}` page: server-rendered, client hydrates; taps send PATCH ops (optimistic, 300 ms batching, 409 → refetch + retry once); polls every 4 s; checks banner; copy link; noindex.
- Fixture `fixtures/costco-2026-12-06.json`; `robots.txt` disallows `/s/`, `/r/`, `/api/`; footer links to `/llms.txt`, `/openapi.json`, repo.

## Deviations from the doc (deliberate)
- JavaScript, not TypeScript (repo is JS since PRD 007). `node:test`, not Vitest. Split ids from `crypto.randomBytes(12)` base64url (16 chars, 96 bits) instead of nanoid. OpenAPI via Zod 4 `z.toJSONSchema` instead of zod-to-openapi. Fake collections + one live Atlas test instead of mongodb-memory-server.
- Later PRDs: MCP endpoint, inline item editing on `/s/{id}`, landing-page rewrite, `/new`, Open Graph image. The local-first `/r/{id}` app from PRDs 004–007 stays as is for now.

## Acceptance (from the doc)
- Costco fixture: subtotal 30232, tax 1603, receipt total 31835, grand 38935, 7787 each, no warn checks.
- Removing one paneer line → `subtotal_mismatch` expected 30232, actual 29533.
- 1,000 random splits: per-person totals + unassigned = grand total.
- `set_members` `nameContains: "paneer"`, `remove: ["chirag"]` changes exactly 4 items; unknown member → 422 with the right `opIndex`, nothing saved.
- Stale `ifVersion` → 409 with the current version.
- Two tabs on one split: a tap in one shows in the other within 5 s; an API patch shows the same way.
- `/openapi.json` validates as OpenAPI 3.1; `/llms.txt` contains the live URLs.
