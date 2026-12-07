import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { handleMessage, PROTOCOL_VERSIONS } from "../lib/mcp.js";

const fixture = JSON.parse(fs.readFileSync(new URL("../fixtures/costco-2026-12-06.json", import.meta.url), "utf8"));

function fakeDb() {
  const docs = new Map();
  return {
    splits: {
      insertOne: async (d) => void docs.set(d._id, structuredClone(d)),
      findOne: async ({ _id }) => (docs.has(_id) ? structuredClone(docs.get(_id)) : null),
      replaceOne: async ({ _id, version }, d) => {
        if (docs.get(_id)?.version !== version) return { matchedCount: 0 };
        docs.set(_id, structuredClone({ ...d, _id }));
        return { matchedCount: 1 };
      },
    },
  };
}
const ctxFor = (db, wait = null) => ({ db: async () => db, limit: async () => wait });
let n = 0;
const rpc = (ctx, method, params) => handleMessage({ jsonrpc: "2.0", id: ++n, method, params }, ctx);
const call = async (ctx, name, args) => (await rpc(ctx, "tools/call", { name, arguments: args })).result;

test("initialize, ping, notifications, unknown method", async () => {
  const ctx = ctxFor(null);
  const init = await rpc(ctx, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } });
  assert.equal(init.result.protocolVersion, "2025-06-18");
  assert.deepEqual(init.result.capabilities, { tools: { listChanged: false } });
  assert.match(init.result.instructions, /create_split/);
  assert.equal((await rpc(ctx, "initialize", { protocolVersion: "1999-01-01" })).result.protocolVersion, PROTOCOL_VERSIONS[0]);
  assert.deepEqual((await rpc(ctx, "ping")).result, {});
  assert.equal(await handleMessage({ jsonrpc: "2.0", method: "notifications/initialized" }, ctx), null);
  assert.equal((await rpc(ctx, "resources/list")).error.code, -32601);
  assert.equal((await handleMessage({ id: 1, method: "ping" }, ctx)).error.code, -32600);
});

test("tools/list: four tools with object input schemas", async () => {
  const { tools } = (await rpc(ctxFor(null), "tools/list")).result;
  assert.deepEqual(tools.map((t) => t.name), ["create_split", "get_split", "patch_split", "get_split_summary"]);
  for (const t of tools) {
    assert.equal(t.inputSchema.type, "object");
    assert.equal(t.inputSchema.$schema, undefined);
  }
  const patch = tools.find((t) => t.name === "patch_split").inputSchema;
  assert.deepEqual(patch.required.sort(), ["id", "ops"]);
});

test("create → patch → summary end to end", async () => {
  const ctx = ctxFor(fakeDb());
  const created = await call(ctx, "create_split", structuredClone(fixture));
  assert.equal(created.isError, undefined);
  assert.match(created.content[0].text, /^Created 'Costco run': 18 items, 5 people, \$389\.35\. 0 warnings\. Open: .*\/s\/[A-Za-z0-9_-]{16}$/);
  const view = JSON.parse(created.content[1].text);

  const patched = await call(ctx, "patch_split", {
    id: view.id,
    ifVersion: 1,
    ops: [{ op: "set_members", items: { nameContains: "paneer" }, remove: ["Chirag"] }],
  });
  assert.match(patched.content[0].text, /^Updated 'Costco run' to version 2/);

  const stale = await call(ctx, "patch_split", { id: view.id, ifVersion: 1, ops: [{ op: "reset_shares" }] });
  assert.equal(stale.isError, true);
  assert.match(stale.content[0].text, /^version_conflict/);

  const bad = await call(ctx, "patch_split", { id: view.id, ops: [{ op: "reset_shares" }, { op: "remove_member", member: "Zed" }] });
  assert.match(bad.content[0].text, /^bad_operation \(op 1\): No member "Zed"/);

  const got = await call(ctx, "get_split", { id: view.id });
  assert.match(got.content[0].text, /version 2/);

  const summary = await call(ctx, "get_split_summary", { id: view.id });
  assert.match(summary.content[0].text, /Chirag → Aditya/);
});

test("tool errors are results, not protocol errors", async () => {
  const ctx = ctxFor(fakeDb());
  const missing = await call(ctx, "get_split", {});
  assert.equal(missing.isError, true);
  assert.match(missing.content[0].text, /^invalid_request: id/);
  assert.match((await call(ctx, "get_split", { id: "AAAAAAAAAAAAAAAA" })).content[0].text, /^not_found/);
  const invalid = await call(ctx, "create_split", { title: "x" });
  assert.equal(invalid.isError, true);
  const warned = await call(ctx, "create_split", { ...structuredClone(fixture), items: fixture.items.slice(1) });
  assert.match(warned.content[0].text, /3 warnings: Items sum to/);
  assert.equal((await call(ctxFor(fakeDb(), 60), "create_split", fixture)).content[0].text, "rate_limited: Too many requests. Try again in 60 seconds.");
  assert.equal((await rpc(ctx, "tools/call", { name: "nope" })).error.code, -32602);
});

test("MCP results carry only recent history", async () => {
  const ctx = ctxFor(fakeDb());
  const view = JSON.parse((await call(ctx, "create_split", structuredClone(fixture))).content[1].text);
  for (let k = 0; k < 25; k++) await call(ctx, "patch_split", { id: view.id, ops: [{ op: "set_meta", title: `T${k}` }] });
  const got = JSON.parse((await call(ctx, "get_split", { id: view.id })).content[1].text);
  assert.equal(got.split.history.length, 20);
  assert.equal(got.split.historyTruncated, true);
  assert.equal(got.split.history.at(-1).changes[0], 'Title: "T23" → "T24"');
});
