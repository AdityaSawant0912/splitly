// Web-standard Request/Response helpers for the API routes. No Next imports.
import { LIMITS } from "./config.js";
import { rateLimit } from "./ratelimit.js";

export const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, PATCH, DELETE, OPTIONS",
  "access-control-allow-headers": "content-type, mcp-protocol-version, mcp-session-id, last-event-id",
  "access-control-expose-headers": "retry-after",
};

export const preflight = () => new Response(null, { status: 204, headers: { ...CORS, "access-control-max-age": "86400" } });

const errorResponse = (status, code, message, headers = {}) => Response.json({ error: { code, message } }, { status, headers: { ...CORS, ...headers } });

export function reply({ status, body, text }) {
  if (text != null) return new Response(text, { status, headers: { ...CORS, "content-type": "text/plain; charset=utf-8" } });
  if (body === undefined) return new Response(null, { status, headers: CORS });
  return Response.json(body, { status, headers: CORS });
}

// The client's IP as the host reports it (Vercel and most proxies set x-forwarded-for).
export const ipOf = (request) => request.headers.get("x-forwarded-for")?.split(",")[0].trim() || request.headers.get("x-real-ip") || "unknown";

// Rate limit, run, and turn surprises into a 500 in the standard error shape.
export async function handle(request, bucket, getDb, run) {
  try {
    const db = await getDb();
    if (!db) return errorResponse(503, "server_error", "No database configured.");
    const wait = await rateLimit(db.ratelimits, ipOf(request), bucket);
    if (wait) return errorResponse(429, "rate_limited", `Too many requests. Try again in ${wait} seconds.`, { "retry-after": String(wait) });
    return reply(await run(db));
  } catch (err) {
    console.error(err);
    return errorResponse(500, "server_error", "Something went wrong on our side.");
  }
}

// The body as text, or null once it passes `max` bytes (stops reading there, so a huge body costs nothing).
export async function readLimited(request, max) {
  const reader = request.body?.getReader();
  if (!reader) return "";
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

// JSON body, at most LIMITS.bodyBytes. -> { value } | { response }
export async function readJson(request) {
  const text = await readLimited(request, LIMITS.bodyBytes);
  if (text == null) return { response: errorResponse(413, "too_large", `The body is over ${LIMITS.bodyBytes / 1024} KB.`) };
  try {
    return { value: JSON.parse(text) };
  } catch {
    return { response: errorResponse(400, "invalid_request", "The body isn't valid JSON.") };
  }
}
