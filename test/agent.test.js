import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { CreateSplit } from "../lib/schema.js";
import { buildSplit, applyOps, PatchError } from "../lib/patch.js";
import { computeSplit, largestRemainder } from "../lib/calc.js";
import { createSplit, getSplit, patchSplit, getSummary } from "../lib/splits.js";
import { rateLimit } from "../lib/ratelimit.js";
import { openapiDocument } from "../lib/openapi.js";
import { llmsText } from "../lib/llms.js";

const fixture = JSON.parse(fs.readFileSync(new URL("../fixtures/costco-2026-12-06.json", import.meta.url), "utf8"));
const costco = () => buildSplit(CreateSplit.parse(structuredClone(fixture)));
const warns = (c) => c.checks.filter((x) => x.level === "warn");

// Minimal in-memory stand-in for the two Mongo collections.
function fakeColl() {
  const docs = new Map();
  return {
    docs,
    async insertOne(d) {
      docs.set(d._id, structuredClone(d));
    },
    async findOne({ _id }) {
      return docs.has(_id) ? structuredClone(docs.get(_id)) : null;
    },
    async replaceOne({ _id, version }, d) {
      const cur = docs.get(_id);
      if (!cur || cur.version !== version) return { matchedCount: 0 };
      docs.set(_id, structuredClone({ ...d, _id }));
      return { matchedCount: 1 };
    },
    async findOneAndUpdate({ _id }, update) {
      const cur = docs.get(_id) ?? { _id, n: 0, ...update.$setOnInsert };
      cur.n += update.$inc.n;
      docs.set(_id, cur);
      return { ...cur };
    },
  };
}
const fakeDb = () => ({ splits: fakeColl(), ratelimits: fakeColl() });

test("Costco fixture: plan's acceptance numbers", () => {
  const c = computeSplit(costco());
  assert.equal(c.subtotalCents, 30232);
  assert.equal(c.taxCents, 1603);
  assert.equal(c.receiptTotalCents, 31835);
  assert.equal(c.grandTotalCents, 38935);
  assert.deepEqual(c.members.map((m) => m.owedCents), [7787, 7787, 7787, 7787, 7787]);
  assert.deepEqual(warns(c), []);
  assert.deepEqual(c.settleUp.map((s) => s.to), ["aditya", "aditya", "aditya", "aditya"]);
});

test("removing one paneer line flags subtotal_mismatch 30232 vs 29533", () => {
  const s = applyOps(costco(), [{ op: "remove_item", id: "kirkland-signature-paneer-4" }]);
  const sub = computeSplit(s).checks.find((x) => x.code === "subtotal_mismatch");
  assert.equal(sub.level, "warn");
  assert.equal(sub.expectedCents, 30232);
  assert.equal(sub.actualCents, 29533);
});

test("1,000 random splits: per-person + unassigned = grand total", () => {
  let seed = 7;
  const rnd = (n) => ((seed = (seed * 1103515245 + 12345) % 2147483648), seed % n);
  for (let t = 0; t < 1000; t++) {
    const members = Array.from({ length: 1 + rnd(8) }, (_, k) => `P${k}`);
    const items = Array.from({ length: 1 + rnd(15) }, (_, k) => {
      const priceCents = rnd(20000);
      const shares = Object.fromEntries(members.filter(() => rnd(3)).map((m) => [m, rnd(4)]));
      return { name: `I${k}`, priceCents, discountCents: rnd(2) ? rnd(priceCents + 1) : 0, depositCents: rnd(200), taxable: !!rnd(2), shares };
    });
    const tax = [{ mode: "allocate", totalCents: rnd(5000) }, { mode: "rate", ratePercent: rnd(1500) / 100, basis: "post_discount" }, { mode: "none" }][rnd(3)];
    const c = computeSplit(buildSplit(CreateSplit.parse({ title: "t", members, items, tax })));
    const owed = c.members.reduce((a, m) => a + m.owedCents, 0);
    assert.equal(owed + c.unassignedCents, c.grandTotalCents);
    assert.ok(c.members.every((m) => Number.isInteger(m.owedCents) && m.owedCents >= 0));
  }
});

test("largestRemainder hits the target exactly", () => {
  assert.deepEqual(largestRemainder([1 / 3, 1 / 3, 1 / 3], 1), [1, 0, 0]);
  assert.deepEqual(largestRemainder([33.4, 33.3, 33.3], 100), [34, 33, 33]);
});

test("set_members nameContains paneer remove chirag changes exactly 4 items", () => {
  const before = costco();
  const after = applyOps(before, [{ op: "set_members", items: { nameContains: "paneer" }, remove: ["chirag"] }]);
  const changed = after.items.filter((i, k) => JSON.stringify(i.shares) !== JSON.stringify(before.items[k].shares));
  assert.equal(changed.length, 4);
  assert.ok(changed.every((i) => !("chirag" in i.shares)));
});

test("ops: shares by name, add_member on fees only, remove_member clears payer", () => {
  let s = costco();
  s = applyOps(s, [
    { op: "set_shares", items: { ids: ["red-bull"] }, shares: { Arya: 2, aditya: 1 } },
    { op: "add_member", name: "Chirag" },
    { op: "remove_member", member: "Aditya" },
  ]);
  assert.deepEqual(s.items.find((i) => i.id === "red-bull").shares, { arya: 2 });
  assert.equal(s.members.at(-1).id, "chirag-2");
  assert.equal(s.items.find((i) => i.kind === "fee").shares["chirag-2"], 1);
  assert.equal(s.items[0].shares["chirag-2"], undefined);
  assert.equal(s.paidBy, undefined);
  assert.equal(computeSplit(s).settleUp.length, 0);
});

test("ops are atomic and report opIndex", () => {
  const s = costco();
  assert.throws(
    () => applyOps(s, [{ op: "reset_shares" }, { op: "set_members", items: { all: true }, remove: ["nobody"] }]),
    (e) => e instanceof PatchError && e.opIndex === 1 && e.status === 422,
  );
  assert.deepEqual(s, costco());
});

test("API: create, read, 304, patch, 409, 422, summary", async () => {
  const db = fakeDb();
  const created = await createSplit(db, structuredClone(fixture));
  assert.equal(created.status, 201);
  const { id, url, version } = created.body;
  assert.match(id, /^[A-Za-z0-9_-]{16}$/);
  assert.ok(url.endsWith(`/s/${id}`));
  assert.equal(version, 1);
  assert.equal(db.splits.docs.get(id).expiresAt instanceof Date, true);
  assert.equal("expiresAt" in created.body.split, false);

  assert.equal((await getSplit(db, id)).status, 200);
  assert.equal((await getSplit(db, id, "1")).status, 304);
  assert.equal((await getSplit(db, "nope")).status, 404);
  assert.equal((await getSplit(db, "A".repeat(16))).status, 404);

  const ok = await patchSplit(db, id, { ifVersion: 1, ops: [{ op: "set_members", items: { nameContains: "paneer" }, remove: ["Chirag"] }] });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.version, 2);

  const stale = await patchSplit(db, id, { ifVersion: 1, ops: [{ op: "reset_shares" }] });
  assert.equal(stale.status, 409);
  assert.deepEqual(stale.body.error.details, { expectedVersion: 1, currentVersion: 2 });
  assert.match(stale.body.error.message, /^Version mismatch: expected version 1, current is 2./);

  const ahead = await patchSplit(db, id, { ifVersion: 5, ops: [{ op: "reset_shares" }] });
  assert.equal(ahead.status, 409);
  assert.match(ahead.body.error.message, /^Version mismatch: expected version 5, current is 2./);

  const bad = await patchSplit(db, id, { ifVersion: 2, ops: [{ op: "reset_shares" }, { op: "rename_member", member: "Zed", name: "Z" }] });
  assert.equal(bad.status, 422);
  assert.equal(bad.body.error.opIndex, 1);
  assert.equal(db.splits.docs.get(id).version, 2); // nothing saved

  const shape = await patchSplit(db, id, { ops: [{ op: "reset_shares" }, { op: "nope" }] });
  assert.equal(shape.status, 400);
  assert.equal(shape.body.error.opIndex, 1);

  const text = (await getSummary(db, id)).text;
  assert.match(text, /^Costco run — total \$389\.35 \(paid by Aditya\)/);
  assert.match(text, /Chirag → Aditya: \$/);
});

test("API: create validation", async () => {
  const db = fakeDb();
  const r = await createSplit(db, { title: "x", members: ["A"], items: [{ name: "p", priceCents: -1 }] });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body.error.details[0].path, ["items", 0, "priceCents"]);
  const unknownPayer = await createSplit(db, { title: "x", members: ["A"], items: [{ name: "p", priceCents: 1 }], paidBy: "B" });
  assert.equal(unknownPayer.status, 400);
  assert.deepEqual(unknownPayer.body.error.details[0].path, ["paidBy"]);
  const big = await createSplit(db, { title: "x", members: ["A"], items: Array(201).fill({ name: "p", priceCents: 1 }) });
  assert.equal(big.status, 413);
  assert.equal(db.splits.docs.size, 0);
});

test("rate limit: blocks after the hourly allowance", async () => {
  const rl = fakeColl();
  const now = Date.UTC(2026, 11, 7, 10, 30);
  for (let i = 0; i < 30; i++) assert.equal(await rateLimit(rl, "1.2.3.4", "create", now), null);
  assert.equal(await rateLimit(rl, "1.2.3.4", "create", now), 1800);
  assert.equal(await rateLimit(rl, "5.6.7.8", "create", now), null);
  assert.equal(await rateLimit(rl, "1.2.3.4", "create", now + 1800_000), null); // next window
  assert.ok([...rl.docs.keys()].every((k) => !k.includes("1.2.3.4")));
});

test("openapi.json and llms.txt", () => {
  const doc = openapiDocument();
  assert.equal(doc.openapi, "3.1.0");
  const s = JSON.stringify(doc);
  for (const [, r] of s.matchAll(/"\$ref":"#\/components\/schemas\/([^"]+)"/g)) assert.ok(doc.components.schemas[r], r);
  assert.ok(!s.includes('"$defs"'));
  const txt = llmsText();
  for (const op of ["set_members", "reset_shares", "/api/splits", "/openapi.json"]) assert.ok(txt.includes(op), op);
});

test("llms.txt: the top is enough on its own, and its example is valid", async () => {
  const { EXAMPLE_CREATE } = await import("../lib/llms.js");
  const top = llmsText().split("\n").slice(0, 60).join("\n");
  for (const s of ["/api/mcp", "/api/splits", "create_split", ...["set_members", "set_shares", "share_all", "add_item", "update_item", "remove_item", "add_member", "rename_member", "remove_member", "set_tax", "set_meta", "reset_shares"].map((o) => `\`${o}\``)])
    assert.ok(top.includes(s), s);
  const block = top.split("```json\n")[1].split("\n```")[0];
  assert.deepEqual(JSON.parse(block), EXAMPLE_CREATE);
  const r = await createSplit(fakeDb(), structuredClone(EXAMPLE_CREATE));
  assert.equal(r.status, 201);
  assert.deepEqual(warns(r.body.computed), []);
});

test("timeline: readable lines for each kind of change", async () => {
  const { describeChanges } = await import("../lib/history.js");
  const s = costco();
  const d = (ops) => describeChanges(s, applyOps(s, ops));
  assert.deepEqual(d([{ op: "set_members", items: { ids: ["tiramisu"] }, only: ["Chirag"] }]), ["Tiramisu: removed Aditya, Mayuresh, Chinmay and Arya"]);
  const t = applyOps(s, [{ op: "set_members", items: { ids: ["tiramisu"] }, only: ["Aditya"] }]);
  assert.deepEqual(describeChanges(t, applyOps(t, [{ op: "set_members", items: { ids: ["tiramisu"] }, only: ["Chirag"] }])), ["Tiramisu: moved from Aditya to Chirag"]);
  assert.deepEqual(d([{ op: "set_shares", items: { ids: ["red-bull"] }, shares: { Arya: 2, Aditya: 1, Chirag: 1, Mayuresh: 1, Chinmay: 1 } }]), ["Red Bull: Arya ×1 → ×2"]);
  assert.deepEqual(d([{ op: "set_members", items: { nameContains: "paneer" }, remove: ["Chirag"] }]).length, 4);
  assert.deepEqual(d([{ op: "update_item", id: "pineapple", fields: { priceCents: 399, taxable: true } }]), ["Pineapple: price $2.99 → $3.99", "Pineapple: now taxable"]);
  assert.deepEqual(d([{ op: "set_meta", paidBy: "Arya" }, { op: "rename_member", member: "Arya", name: "Aarya" }]), ["Paid by: Aditya → Aarya", "Renamed Arya to Aarya"]);
  assert.deepEqual(d([{ op: "remove_member", member: "Chirag" }]), ["Removed Chirag"]);
  assert.deepEqual(d([{ op: "add_member", name: "Sam" }]), ["Added Sam"]);
  const moved = applyOps(s, [{ op: "set_members", items: { all: true }, remove: ["Chirag"] }]);
  assert.deepEqual(describeChanges(moved, applyOps(moved, [{ op: "reset_shares" }])), ["Reset: everyone shares every item"]);
  assert.deepEqual(d([{ op: "mark_finished" }]), ["Marked finished"]);
  assert.deepEqual(d([{ op: "share_all", items: { all: true } }]), []);
});

test("timeline: API records entries with time, version and channel", async () => {
  const db = fakeDb();
  const { id } = (await createSplit(db, structuredClone(fixture), "mcp")).body;
  await patchSplit(db, id, { ops: [{ op: "mark_finished" }] }, "web");
  await patchSplit(db, id, { ops: [{ op: "share_all", items: { all: true } }] }); // no visible change: no entry
  const after = await patchSplit(db, id, { ops: [{ op: "update_item", id: "pineapple", fields: { priceCents: 399 } }] }, "api");
  const h = after.body.split.history;
  assert.deepEqual(h.map((e) => [e.version, e.via, e.changes[0]]), [
    [1, "mcp", "Created with 18 items and 5 people"],
    [2, "web", "Marked finished"],
    [4, "api", "Pineapple: price $2.99 → $3.99"],
  ]);
  assert.ok(h.every((e) => e.at instanceof Date));
  assert.ok(after.body.split.finishedAt instanceof Date);
  assert.ok(h[2].at >= after.body.split.finishedAt);
});

test("create assumes nothing: items without shares start unassigned", async () => {
  const { defaultShares, ...body } = structuredClone(fixture);
  const r = await createSplit(fakeDb(), body, "mcp");
  assert.equal(r.status, 201);
  assert.ok(r.body.split.items.every((i) => Object.keys(i.shares).length === 0));
  assert.equal(r.body.computed.unassignedCents, r.body.computed.grandTotalCents);
  const un = r.body.checks.find((c) => c.code === "unassigned");
  assert.equal(un.level, "warn");
  assert.match(un.message, /Assign them with set_members/);
  // Explicit shares still apply; add_item without shares still means everyone.
  const one = await createSplit(fakeDb(), { title: "t", members: ["A", "B"], items: [{ name: "x", priceCents: 100, shares: { A: 1 } }, { name: "y", priceCents: 50 }] });
  assert.deepEqual(one.body.split.items.map((i) => i.shares), [{ a: 1 }, {}]);
  assert.deepEqual(applyOps(one.body.split, [{ op: "add_item", item: { name: "z", priceCents: 1 } }]).items[2].shares, { a: 1, b: 1 });
});

test("readLimited stops past the size limit", async () => {
  const { readLimited } = await import("../lib/http.js");
  const req = (s) => new Request("http://x/", { method: "POST", body: s });
  assert.equal(await readLimited(req("hello"), 10), "hello");
  assert.equal(await readLimited(req("x".repeat(11)), 10), null);
});

test("live MongoDB round-trip", { skip: !process.env.MONGODB_URI && "MONGODB_URI not set" }, async () => {
  const { getDb } = await import("../lib/db.js");
  const db = await getDb();
  const { id } = (await createSplit(db, structuredClone(fixture), "api")).body;
  try {
    const p = await patchSplit(db, id, { ifVersion: 1, ops: [{ op: "mark_finished" }] });
    assert.equal(p.status, 200);
    const g = await getSplit(db, id);
    assert.equal(g.body.version, 2);
    assert.deepEqual(g.body.split.history.map((e) => e.changes[0]), ["Created with 18 items and 5 people", "Marked finished"]);
  } finally {
    await db.splits.deleteOne({ _id: id });
    await globalThis.__splitlyMongo.close();
  }
});

test("timeline tells same-named items apart", async () => {
  const { describeChanges } = await import("../lib/history.js");
  const s = buildSplit(CreateSplit.parse({ title: "t", members: ["A", "B"], defaultShares: "everyone", items: [{ name: "Ginger", priceCents: 100 }, { name: "Ginger", priceCents: 120 }, { name: "Milk", priceCents: 300 }] }));
  const t = applyOps(s, [{ op: "set_members", items: { ids: ["ginger-2"] }, remove: ["B"] }, { op: "update_item", id: "milk", fields: { priceCents: 350 } }]);
  assert.deepEqual(describeChanges(s, t), ["Milk: price $3.00 → $3.50", "Ginger (2 of 2): removed B"]);
  assert.deepEqual(describeChanges(s, applyOps(s, [{ op: "remove_item", id: "ginger" }])), ['Removed item "Ginger (1 of 2)"']);
});
