# PRD 008 — Plan

1. `lib/config.js`, `lib/schema.js` (Zod), `lib/calc.js`, `lib/patch.js`, `lib/agentIds.js`, `lib/summary.js` + unit tests incl. Costco fixture and property test.
2. `lib/splits.js` (service, injectable collections), `lib/ratelimit.js`, `lib/db.js` indexes; API tests on fakes + live Atlas.
3. Route handlers under `app/api/splits`, `app/openapi.json`, `app/llms.txt`, `app/llms-full.txt`, `app/robots.js`.
4. `/s/[id]` server page + `components/agent/SplitClient.js`.
5. Footer links; README; headless two-tab check; redocly lint of `/openapi.json`; caveman review.
