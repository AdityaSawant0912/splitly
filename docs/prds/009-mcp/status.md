# PRD 009 — Status

**State:** Done (the hands-on check in Claude is waiting on deploy)

## Log
- 2026-12-07 — Spec from the build plan; `lib/mcp.js`, `app/api/mcp/route.js`, tests, llms.txt MCP section.

- 2026-12-07 — MCP confirmed live in production. Agent discoverability: landing page states the llms.txt, MCP and REST URLs in visible text (each URL one text node, so HTML-to-text keeps it whole); every page's <head> has `<link rel="alternate" type="text/plain" href="/llms.txt">` and `<link rel="service-desc" href="/openapi.json">`; llms.txt now opens with the URLs, a complete create example (tested: valid, no warnings) and the op list, all within the first 60 lines.

## Verification
- `npm test`: 37 pass (4 new: lifecycle and errors, tool list and schemas, create → patch → summary, tool errors and rate limits as `isError` results).
- Live over HTTP (`next start` + Atlas): initialize 200 (negotiated 2025-06-18), initialized 202, tools/list, create_split ("Created 'Costco run': 18 items, 5 people, $389.35. 0 warnings. Open: …"), patch_split v2, get_split_summary, `/s/{id}` 200, batch, parse error -32700, GET 405, CORS preflight. Test splits deleted from Atlas.

## Review (caveman)
- An unsupported `MCP-Protocol-Version` header isn't rejected with 400; `initialize` negotiates the version anyway. Left as is.
- No `Origin` check: public server, no auth (see spec).
- `patch_split` is marked destructive, so clients may ask before each patch. Accurate; kept.

## Next
- Deploy, then add `https://splitly.adityasawant.dev/api/mcp` in Claude (Settings → Connectors → Add custom connector) and split a real receipt.
