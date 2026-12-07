# PRD 009 — MCP server

Source: the owner's build plan, section "MCP server".

## Goal
An agent with the connector added creates a correct split from a receipt in one tool call, then edits it on request.

## Scope
- `POST /api/mcp`: MCP over Streamable HTTP, stateless (no sessions, no SSE; JSON responses). Protocol versions 2025-11-25, 2025-06-18, 2025-03-26.
- Tools `create_split`, `get_split`, `patch_split`, `get_split_summary`, with the plan's descriptions. Input schemas come from the same Zod schemas as the REST API.
- Results are two text blocks: a one-line summary the agent can relay ("Created 'Costco run': 18 items, 5 people, $389.35. 0 warnings. Open: <url>"), then the full split view as JSON. Tool failures come back as `isError` results with the REST error code and message, so the agent can fix and retry.
- Server `instructions`: workflow and parsing rules, plus a link to `/llms.txt`.
- Same rate-limit buckets as REST; splits created here have `createdVia: "mcp"`.
- `/llms.txt` lists the MCP URL and how to add it in Claude.

## Deviations
- Hand-written JSON-RPC (`lib/mcp.js`, about 150 lines) instead of `mcp-handler` + SDK: fewer dependencies, and no Zod 4 / Next 16 compatibility risk. Path is `/api/mcp`, not `/api/mcp/[transport]` (no SSE transport needed).
- No `Origin` check: the DNS-rebinding rule protects local servers; this one is public and has no auth.

## Acceptance
- `initialize` → `tools/list` → `create_split` → `patch_split` → `get_split_summary` works over HTTP, and the URL in the first result opens the page.
- Then by hand: add the connector in Claude and split a real receipt.
