// MCP server: stateless Streamable HTTP (JSON responses, no SSE, no sessions). One JSON-RPC message in, one out.
// Tools call the same service functions as REST, so validation, limits and results match.
import { z } from "zod";
import { APP_NAME, APP_URL } from "./config.js";
import { CreateSplit, PatchSplit } from "./schema.js";
import { createSplit, getSplit, patchSplit, getSummary } from "./splits.js";
import { formatMoney } from "./calc.js";

export const PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];

const Id = z.object({ id: z.string().min(1).describe("The split id from create_split (also the last part of its url)") }).strict();
const schema = (s) => {
  const { $schema, ...json } = z.toJSONSchema(s, { io: "input" });
  return json;
};

// Tool descriptions are part of the product (wording from the build plan).
const TOOLS = [
  {
    name: "create_split",
    bucket: "create",
    description:
      "Create a shared bill split from a parsed receipt. Include every line item in receipt order, with prices in integer cents. Keep repeated lines (4× paneer) as separate items so different people can take them. Put coupons in discountCents and bottle deposits in depositCents on the item they belong to. Mark taxable lines and pass the printed tax as tax.mode = allocate. Pass the printed subtotal, tax, total and item count in receipt so the server can check your parsing. Fees not on the receipt (a membership, a delivery tip) are items with kind = fee. Nobody shares an item until assigned: set shares on items, or defaultShares = everyone only if the user said everyone shares everything; otherwise read the unassigned check and ask the user who had what. Returns a url for the user and an id for later edits. Never include card numbers, member numbers or other personal identifiers.",
    inputSchema: schema(CreateSplit),
    annotations: { title: "Create split", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    run: (db, args) => createSplit(db, args, "mcp"),
    line: (v) => `Created '${v.split.title}'`,
  },
  {
    name: "get_split",
    bucket: "read",
    description: "Read a split's current items, who shares each one, per-person totals and checks. Call this before patching if the user may have edited it in the browser.",
    inputSchema: schema(Id),
    annotations: { title: "Get split", readOnlyHint: true, openWorldHint: false },
    run: (db, args) => getSplit(db, Id.parse(args).id),
    line: (v) => `'${v.split.title}' (version ${v.version})`,
  },
  {
    name: "patch_split",
    bucket: "patch",
    description:
      "Change a split with named operations, applied atomically and in order. Select items by ids or nameContains; refer to people by name. Examples: remove someone from items, give uneven shares, fix a price, add a fee, set who paid. Send ifVersion from your last read; on a version conflict, call get_split and redo the change.",
    inputSchema: schema(PatchSplit.extend(Id.shape)),
    annotations: { title: "Patch split", readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    run: (db, { id, ...body }) => patchSplit(db, String(id ?? ""), body, "mcp"),
    line: (v) => `Updated '${v.split.title}' to version ${v.version}`,
  },
  {
    name: "get_split_summary",
    bucket: "read",
    description: "Get a short plain-text summary of who owes whom, ready to paste into a group chat.",
    inputSchema: schema(Id),
    annotations: { title: "Get summary", readOnlyHint: true, openWorldHint: false },
    run: (db, args) => getSummary(db, Id.parse(args).id),
  },
];

export const INSTRUCTIONS = `${APP_NAME} splits a shared receipt between people, exact to the cent.
Workflow: parse the receipt, call create_split once with every line item, read checks in the result and fix any warn with patch_split, then give the user the url. For changes the user asks for later, use patch_split (call get_split first if they may have edited in the browser).
Parsing: one item per printed line; number repeats ("KS Paneer 1"…"KS Paneer 4"); expand store codes into readable names and keep the original in rawName; a coupon line referring to another item becomes discountCents on that item; a deposit/CRV line becomes depositCents on the item above it; set taxable from the receipt's tax flag and pass the printed tax with tax.mode = allocate.
Full guide: ${APP_URL}/llms.txt`;

const text = (t) => ({ type: "text", text: t });

// The one-line answer an agent can relay, then the full view as JSON.
function toolResult(tool, res) {
  if (res.status >= 400) {
    const e = res.body.error;
    const where = e.opIndex != null ? ` (op ${e.opIndex})` : "";
    const details = e.details ? `\n${JSON.stringify(e.details)}` : "";
    return { content: [text(`${e.code}${where}: ${e.message}${details}`)], isError: true };
  }
  if (res.text != null) return { content: [text(res.text)] };
  // Recent history only: the full timeline would flood the agent's context on every call.
  const v = res.body.split.history?.length > 20 ? { ...res.body, split: { ...res.body.split, history: res.body.split.history.slice(-20), historyTruncated: true } } : res.body;
  const c = v.computed;
  const warns = v.checks.filter((x) => x.level === "warn");
  const line =
    `${tool.line(v)}: ${v.split.items.length} items, ${v.split.members.length} people, ${formatMoney(c.grandTotalCents, v.split.currency)}. ` +
    `${warns.length} warning${warns.length === 1 ? "" : "s"}${warns.length ? ": " + warns.map((w) => w.message).join(" ") : "."} Open: ${v.url}`;
  return { content: [text(line), text(JSON.stringify(v))] };
}

const rpcError = (id, code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

// One JSON-RPC message → a response object, or null for notifications/responses.
// ctx = { db() → collections (only opened for tool calls), limit(bucket) → seconds to wait | null }
export async function handleMessage(msg, ctx) {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0") return rpcError(msg?.id, -32600, "Invalid JSON-RPC message");
  if (msg.method == null) return null; // a response to us; we never send requests
  const isNotification = !("id" in msg);
  if (isNotification) return null;
  const ok = (result) => ({ jsonrpc: "2.0", id: msg.id, result });
  const params = msg.params ?? {};

  switch (msg.method) {
    case "initialize": {
      const asked = params.protocolVersion;
      return ok({
        protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: APP_NAME.toLowerCase(), title: APP_NAME, version: "1.0.0", websiteUrl: APP_URL },
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: TOOLS.map(({ name, description, inputSchema, annotations }) => ({ name, title: annotations.title, description, inputSchema, annotations })) });
    case "tools/call": {
      const tool = TOOLS.find((t) => t.name === params.name);
      if (!tool) return rpcError(msg.id, -32602, `Unknown tool: ${params.name}`);
      const args = params.arguments ?? {};
      if (typeof args !== "object" || Array.isArray(args)) return ok({ content: [text("invalid_request: arguments must be an object")], isError: true });
      const wait = await ctx.limit(tool.bucket);
      if (wait) return ok({ content: [text(`rate_limited: Too many requests. Try again in ${wait} seconds.`)], isError: true });
      let res;
      try {
        res = await tool.run(await ctx.db(), args);
      } catch (err) {
        if (!(err instanceof z.ZodError)) throw err;
        res = { status: 400, body: { error: { code: "invalid_request", message: err.issues.map((i) => `${i.path.join(".") || "arguments"}: ${i.message}`).join("; ") } } };
      }
      return ok(toolResult(tool, res));
    }
    default:
      return rpcError(msg.id, -32601, `Method not found: ${msg.method}`);
  }
}
