import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { getReceipt, putReceipt, readLimited, MAX_BODY } from "../lib/receiptApi.js";
import costco from "../lib/receipts/costco-1206.js";

const newId = () => randomBytes(16).toString("base64url"); // 22 chars
const state = { receipt: costco, w: { mem: { chirag: 0 } }, payer: "aditya", mode: "split", share: null, shared: true };

function fakeCollection() {
  const m = new Map();
  return {
    findOne: async ({ _id }) => m.get(_id) ?? null,
    updateOne: async ({ _id }, { $set }) => void m.set(_id, { _id, ...m.get(_id), ...$set }),
  };
}

test("API round-trips state and rejects bad input (fake DB)", async () => {
  const db = fakeCollection();
  const id = newId();
  assert.equal((await getReceipt(db, id)).status, 404);
  assert.equal((await putReceipt(db, id, JSON.stringify(state))).status, 204);
  const got = await getReceipt(db, id);
  assert.equal(got.status, 200);
  assert.deepEqual(got.body.data, state);
  assert.ok(got.body.updatedAt);

  assert.equal((await getReceipt(db, "short")).status, 400);
  assert.equal((await getReceipt(db, "a".repeat(21))).status, 400);
  assert.equal((await putReceipt(db, "../x", "{}")).status, 400);
  assert.equal((await putReceipt(db, id, "not json")).status, 400);
  assert.equal((await putReceipt(db, id, '{"receipt":{}}')).status, 400);
  assert.equal((await putReceipt(db, id, '{"$where":"1"}')).status, 400);
  assert.equal((await putReceipt(db, id, null)).status, 413);
  assert.equal((await getReceipt(null, id)).status, 503);
  assert.equal((await putReceipt(null, id, "{}")).status, 503);
});

test("readLimited stops past the size limit", async () => {
  const req = (body) => new Request("http://x", { method: "PUT", body });
  assert.equal(await readLimited(req("hello")), "hello");
  assert.equal(await readLimited(req("x".repeat(MAX_BODY))), "x".repeat(MAX_BODY));
  assert.equal(await readLimited(req("x".repeat(MAX_BODY + 1))), null);
  assert.equal(await readLimited(new Request("http://x")), "");
});

test("live MongoDB round-trip", { skip: !process.env.MONGODB_URI && "MONGODB_URI not set" }, async () => {
  const { getReceipts } = await import("../lib/db.js");
  const receipts = getReceipts();
  after(() => globalThis.__splitlyMongo.close());
  assert.ok(!receipts.dbName.includes("/"));
  const id = "test-" + newId();
  try {
    assert.equal((await putReceipt(receipts, id, JSON.stringify(state))).status, 204);
    assert.deepEqual((await getReceipt(receipts, id)).body.data, state);
    assert.equal((await putReceipt(receipts, id, JSON.stringify({ ...state, payer: "arya" }))).status, 204);
    assert.equal((await getReceipt(receipts, id)).body.data.payer, "arya");
    assert.equal(await receipts.countDocuments({ _id: id }), 1);
  } finally {
    await receipts.deleteOne({ _id: id });
  }
});
