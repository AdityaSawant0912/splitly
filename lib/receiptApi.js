// Shared-receipt API logic, independent of Next so it can be tested with a fake collection.
// receipts: a MongoDB collection (or anything with findOne/updateOne), or null when no DB is configured.

import { SHARE_ID } from "./ids.js";
export { SHARE_ID };
export const MAX_BODY = 256 * 1024;

const isState = (s) => s && typeof s === "object" && Array.isArray(s.receipt?.people) && Array.isArray(s.receipt?.items);

// -> { status, body? }   body is a JSON-able object
export async function getReceipt(receipts, id) {
  if (!SHARE_ID.test(id)) return { status: 400, body: { error: "Bad id" } };
  if (!receipts) return { status: 503, body: { error: "No database configured" } };
  const doc = await receipts.findOne({ _id: id });
  return doc ? { status: 200, body: { data: JSON.parse(doc.data), updatedAt: doc.updatedAt } } : { status: 404, body: { error: "Not found" } };
}

// text: raw request body (already size-checked by the caller, or null if too large)
export async function putReceipt(receipts, id, text) {
  if (!SHARE_ID.test(id)) return { status: 400, body: { error: "Bad id" } };
  if (!receipts) return { status: 503, body: { error: "No database configured" } };
  if (text == null) return { status: 413, body: { error: "Too large" } };
  let state;
  try {
    state = JSON.parse(text);
  } catch {}
  if (!isState(state)) return { status: 400, body: { error: "Bad receipt" } };
  // Stored as a string: no Mongo operators or odd keys from the client ever reach the query layer.
  await receipts.updateOne({ _id: id }, { $set: { data: JSON.stringify(state), updatedAt: new Date() } }, { upsert: true });
  return { status: 204 };
}

// Read a Web Request body, giving up past MAX_BODY bytes. -> string | null
export async function readLimited(request, max = MAX_BODY) {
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
