import { getDb } from "@/lib/db";
import { handle, preflight } from "@/lib/http";
import { getSummary } from "@/lib/splits";

export const OPTIONS = preflight;

export async function GET(request, { params }) {
  const { id } = await params;
  return handle(request, "read", getDb, (db) => getSummary(db, id));
}
