import { getDb } from "@/lib/db";
import { CORS, ipOf, preflight, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/ratelimit";
import { handleMessage } from "@/lib/mcp";

export const OPTIONS = preflight;

// Stateless server: no SSE stream to open and no session to end.
const notAllowed = () => new Response(null, { status: 405, headers: { ...CORS, allow: "POST, OPTIONS" } });
export const GET = notAllowed;
export const DELETE = notAllowed;

export async function POST(request) {
  const body = await readJson(request);
  if (body.response?.status === 400)
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error: the body isn't valid JSON" } }, { status: 400, headers: CORS });
  if (body.response) return body.response;
  let db;
  const ctx = {
    db: async () => {
      db ??= await getDb();
      if (!db) throw new Error("No database configured");
      return db;
    },
    limit: async (bucket) => rateLimit((await ctx.db()).ratelimits, ipOf(request), bucket),
  };
  const run = async (msg) => {
    try {
      return await handleMessage(msg, ctx);
    } catch (err) {
      console.error(err);
      return { jsonrpc: "2.0", id: msg?.id ?? null, error: { code: -32603, message: "Something went wrong on our side." } };
    }
  };
  // Single messages per the current spec; arrays are older clients' batches.
  const out = Array.isArray(body.value) ? (await Promise.all(body.value.map(run))).filter(Boolean) : await run(body.value);
  if (out == null || (Array.isArray(out) && !out.length)) return new Response(null, { status: 202, headers: CORS });
  return Response.json(out, { headers: CORS });
}
