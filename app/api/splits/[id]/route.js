import { getDb } from "@/lib/db";
import { handle, preflight, readJson } from "@/lib/http";
import { getSplit, patchSplit } from "@/lib/splits";

export const OPTIONS = preflight;

export async function GET(request, { params }) {
  const { id } = await params;
  const since = new URL(request.url).searchParams.get("sinceVersion");
  // Page polls (sinceVersion) get their own, larger allowance: a household shares one IP.
  return handle(request, since == null ? "read" : "poll", getDb, (db) => getSplit(db, id, since));
}

export async function PATCH(request, { params }) {
  const { id } = await params;
  const body = await readJson(request);
  if (body.response) return body.response;
  // The split page marks its own requests so the timeline can say where a change came from. Informational only.
  const via = request.headers.get("x-splitly-via") === "web" ? "web" : "api";
  return handle(request, "patch", getDb, (db) => patchSplit(db, id, body.value, via));
}
