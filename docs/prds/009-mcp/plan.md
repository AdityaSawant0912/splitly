# PRD 009 — Plan

1. `lib/mcp.js`: `handleMessage(msg, ctx)` for initialize / ping / tools/list / tools/call; tool table; results and errors.
2. `app/api/mcp/route.js`: POST (202 for notifications, -32700 on bad JSON, array batches for older clients), GET/DELETE 405, CORS incl. `mcp-protocol-version`.
3. `test/mcp.test.js` on a fake DB; live run over HTTP against Atlas.
4. `/llms.txt` + README; caveman review.
