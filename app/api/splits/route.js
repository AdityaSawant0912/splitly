import { getDb } from "@/lib/db";
import { handle, preflight, readJson } from "@/lib/http";
import { createSplit } from "@/lib/splits";

export const OPTIONS = preflight;

export async function POST(request) {
  const body = await readJson(request);
  if (body.response) return body.response;
  const via = request.headers.get("x-splitly-via") === "web" ? "web" : "api"; // the /new form; informational only
  return handle(request, "create", getDb, (db) => createSplit(db, body.value, via));
}
