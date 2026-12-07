# PRD 008 — Status

**State:** Done

## Log
- 2026-12-07 — PRD written from the original build plan doc.
- 2026-12-07 — Core: `lib/schema.js` (Zod), `lib/calc.js`, `lib/patch.js`, `lib/agentIds.js`, `lib/summary.js`, fixture. Plan's acceptance numbers match exactly (30232 / 1603 / 31835 / 38935, 7787 each; paneer removal → 30232 vs 29533).
- 2026-12-07 — API: `lib/splits.js`, `lib/http.js`, `lib/ratelimit.js`, `getDb()` with TTL indexes; routes, `/openapi.json`, `/llms.txt`, `/llms-full.txt`, `robots.txt`; footer links.
- 2026-12-07 — `/s/{id}` page: server render + `components/SplitClient.js` (ops, 300 ms batching, 409 refetch + retry once, 4 s polling, checks banner, copy link, noindex).

## Verification
- `npm test`: 33 pass (11 new: acceptance numbers, 1,000-split property test, set_members ×4, opIndex + atomicity, 304/409/422/400, summary, rate limit windows + hashed keys, OpenAPI refs resolve).
- Live Atlas via `next start`: create 201 → 304 → patch v2 → stale 409 → unknown member 422 → bad JSON 400 → CORS preflight 204 → summary text → `/s/{id}` 200, unknown 404.
- Headless Edge, two tabs: tap in A shows in B after 1.8 s with "Updated" highlight; API patch shows after 3.9 s; burst of taps converges; no console errors; no horizontal scroll at 375 / 1280.
- Test splits deleted from Atlas.

## Review (caveman) — fixed
- Hydration mismatch (#418): link text read `window.location` on the client, `APP_URL` on the server → render `initial.url`.
- Household on one IP would hit the read limit with two tabs polling → `sinceVersion` polls get their own 7,200/h bucket.
- Page shipped `computed` the client recomputes → pass split only.
- `readLimited` ignored the 64 KB cap argument → takes `max`.
- Summary listed every item per person → "everything" / "everything except …".

## Not done / deviations
- OpenAPI not run through an external 3.1 validator (the `npx @redocly/cli` download was blocked here); the test checks every `$ref` resolves and no stray `$defs`.
- MCP, inline item editing, landing rewrite, `/new`, OG image: later PRDs. `/r/{id}` local-first app unchanged.
- Set `APP_URL` on the host (defaults to https://splitly.adityasawant.dev in production).
