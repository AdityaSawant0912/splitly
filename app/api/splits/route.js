import { getDb } from "@/lib/db";
import { handle, preflight, readJson } from "@/lib/http";
import { createSplit } from "@/lib/splits";

export const OPTIONS = preflight;

export async function POST(request) {
  const body = await readJson(request);
  if (body.response) return body.response;
  return handle(request, "create", getDb, (db) => createSplit(db, body.value, "api"));
}
