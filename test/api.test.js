import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { handler, receiptsCollection } from "../serve.js";
import costco from "../src/receipts/costco-1206.js";

const newId = () => randomBytes(16).toString("base64url"); // 22 chars
const state = { receipt: costco, w: { mem: { chirag: 0 } }, payer: "aditya", mode: "split" };

async function serve(receipts) {
  const server = createServer(handler({ receipts, root: process.cwd() }));
  await new Promise((r) => server.listen(0, r));
  after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  return (path, init) => fetch(base + path, init);
}
const put = (body) => ({ method: "PUT", headers: { "content-type": "application/json" }, body });

function fakeCollection() {
  const m = new Map();
  return {
    findOne: async ({ _id }) => m.get(_id) ?? null,
    updateOne: async ({ _id }, { $set }) => void m.set(_id, { _id, ...m.get(_id), ...$set }),
  };
}

test("API round-trips state and rejects bad input (fake DB)", async () => {
  const req = await serve(fakeCollection());
  const id = newId();
  assert.equal((await req(`/api/receipts/${id}`)).status, 404);
  assert.equal((await req(`/api/receipts/${id}`, put(JSON.stringify(state)))).status, 204);
  const got = await (await req(`/api/receipts/${id}`)).json();
  assert.deepEqual(got.data, state);
  assert.ok(got.updatedAt);

  assert.equal((await req(`/api/receipts/short`)).status, 400);
  assert.equal((await req(`/api/receipts/${"a".repeat(21)}`)).status, 400);
  assert.equal((await req(`/api/receipts/${id}`, put("not json"))).status, 400);
  assert.equal((await req(`/api/receipts/${id}`, put('{"receipt":{}}'))).status, 400);
  assert.equal((await req(`/api/receipts/${id}`, put('{"$where":"1"}'))).status, 400);
  const big = JSON.stringify({ ...state, pad: "x".repeat(300 * 1024) });
  assert.equal((await req(`/api/receipts/${id}`, put(big))).status, 413);
  assert.equal((await req(`/api/receipts/${id}`, { method: "DELETE" })).status, 405);
  assert.equal((await req(`/api/nope`)).status, 404);
});

test("static server hides dotfiles and node_modules", async () => {
  const req = await serve(null);
  assert.equal((await req("/")).status, 200);
  assert.equal((await req("/src/split.js")).status, 200);
  assert.equal((await req("/.env")).status, 404);
  assert.equal((await req("/.git/config")).status, 404);
  assert.equal((await req("/node_modules/mongodb/package.json")).status, 404);
  assert.equal((await req("/%E0%A4%A")).status, 400);
  assert.equal((await req(`/api/receipts/${newId()}`)).status, 503);
});

test("live MongoDB round-trip", { skip: !process.env.MONGODB_URI && "MONGODB_URI not set" }, async () => {
  const { MongoClient } = await import("mongodb");
  const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  await client.connect();
  after(() => client.close());
  const receipts = receiptsCollection(client);
  assert.ok(!receipts.dbName.includes("/"));
  const req = await serve(receipts);
  const id = "test-" + newId();
  try {
    assert.equal((await req(`/api/receipts/${id}`, put(JSON.stringify(state)))).status, 204);
    assert.deepEqual((await (await req(`/api/receipts/${id}`)).json()).data, state);
    const next = { ...state, payer: "arya" };
    assert.equal((await req(`/api/receipts/${id}`, put(JSON.stringify(next)))).status, 204);
    assert.equal((await (await req(`/api/receipts/${id}`)).json()).data.payer, "arya");
    assert.equal(await receipts.countDocuments({ _id: id }), 1);
  } finally {
    await receipts.deleteOne({ _id: id });
  }
});
