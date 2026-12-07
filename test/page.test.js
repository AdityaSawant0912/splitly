import { test } from "node:test";
import assert from "node:assert/strict";
import { sortPeople } from "../lib/people.js";
import { getItemLabels, getInitials } from "../lib/labels.js";

test("getItemLabels: unique names unchanged, duplicates numbered in receipt order", () => {
  const items = [
    { id: "a", name: "Milk" },
    { id: "b", name: "Ginger" },
    { id: "c", name: "Eggs" },
    { id: "d", name: "Ginger" },
    { id: "e", name: "Ginger" },
  ];
  assert.deepEqual(getItemLabels(items), { a: "Milk", b: "Ginger (1 of 3)", c: "Eggs", d: "Ginger (2 of 3)", e: "Ginger (3 of 3)" });
  assert.deepEqual(getItemLabels(items.slice(0, 4)).d, "Ginger (2 of 2)");
});

test("getInitials: one letter unless first letters collide", () => {
  const m = (id, name) => ({ id, name });
  assert.deepEqual(getInitials([m("1", "Aditya"), m("2", "Chinmay"), m("3", "Chirag"), m("4", "arya")]), { 1: "Ad", 2: "Cn", 3: "Cr", 4: "Ar" });
  assert.deepEqual(getInitials([m("1", "Sam"), m("2", "Sam")]), { 1: "S1", 2: "S2" });
  assert.deepEqual(getInitials([m("1", "Mayuresh")]), { 1: "M" });
});

const members = ["a", "b", "c", "d"].map((id) => ({ id }));

test("sortPeople: by amount, ties keep previous order, people with no items last in member order", () => {
  const owed = { a: 100, b: 300, c: 0, d: 100 };
  const items = { a: 2, b: 3, c: 0, d: 1 };
  assert.deepEqual(sortPeople([], members, owed, items), ["b", "a", "d", "c"]);
  assert.deepEqual(sortPeople(["d", "b", "a", "c"], members, owed, items), ["b", "d", "a", "c"]);
  assert.deepEqual(sortPeople(["b", "a"], members, { a: 0, b: 0, c: 0, d: 0 }, {}), ["a", "b", "c", "d"]);
});

test("groupHistory: same source within 60 s groups; newest first", async () => {
  const { groupHistory } = await import("../lib/history.js");
  const e = (v, s, via = "web") => ({ version: v, via, at: new Date(Date.UTC(2026, 0, 1, 0, 0, s)).toISOString(), changes: [] });
  const g = groupHistory([e(1, 0, "mcp"), e(2, 10), e(3, 50), e(4, 105), e(5, 106, "api"), e(6, 300)]);
  assert.deepEqual(g.map((x) => x.map((y) => y.version)), [[6], [5], [4, 3, 2], [1]]);
  assert.deepEqual(groupHistory([]), []);
});

test("receipt adjustment: fixes a short subtotal without tripping the item count", async () => {
  const fs = await import("node:fs");
  const { CreateSplit } = await import("../lib/schema.js");
  const { buildSplit, applyOps } = await import("../lib/patch.js");
  const { computeSplit, ADJUSTMENT } = await import("../lib/calc.js");
  let s = buildSplit(CreateSplit.parse(JSON.parse(fs.readFileSync(new URL("../fixtures/costco-2026-12-06.json", import.meta.url), "utf8"))));
  s.receipt = { ...s.receipt, subtotalCents: s.receipt.subtotalCents + 5, totalCents: s.receipt.totalCents + 5 };
  assert.ok(computeSplit(s).checks.some((c) => c.level === "warn"));
  s = applyOps(s, [{ op: "add_item", item: { name: ADJUSTMENT, priceCents: 5, taxable: false } }]);
  assert.deepEqual(computeSplit(s).checks.filter((c) => c.level === "warn"), []);
});

test("robots.txt: split links stay fetchable for agents, /api/ does not", async () => {
  const { default: robots } = await import("../app/robots.js");
  const { disallow } = robots().rules;
  assert.ok(!disallow.some((p) => "/s/abc".startsWith(p)));
  assert.ok(disallow.includes("/api/"));
});

test("eachLimit: visits every item, never more than the limit at once", async () => {
  const { eachLimit } = await import("../lib/recent.js");
  let active = 0, peak = 0;
  const seen = [];
  await eachLimit([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 3, async (n) => {
    peak = Math.max(peak, ++active);
    await new Promise((r) => setTimeout(r, 5));
    seen.push(n);
    active--;
  });
  assert.equal(peak, 3);
  assert.deepEqual(seen.sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  await eachLimit([], 6, () => assert.fail());
});

test("finish: its own event, never grouped, and re-finishing needs a change first", async () => {
  const fs = await import("node:fs");
  const { CreateSplit } = await import("../lib/schema.js");
  const { buildSplit, applyOps, PatchError } = await import("../lib/patch.js");
  const { describeChanges, historyEntries, appendHistory, groupHistory, FINISHED } = await import("../lib/history.js");
  let s = buildSplit(CreateSplit.parse(JSON.parse(fs.readFileSync(new URL("../fixtures/costco-2026-12-06.json", import.meta.url), "utf8"))));
  s.history = [{ at: "2026-01-01T00:00:00.000Z", version: 1, via: "web", changes: ["Created"] }];
  let t = 0;
  const write = (ops) => {
    const now = new Date(Date.UTC(2026, 0, 1, 0, 0, (t += 5)));
    const next = applyOps(s, ops, now);
    next.history = appendHistory(s.history, ...historyEntries(now.toISOString(), s.history.at(-1).version + 1, "web", describeChanges(s, next)));
    s = next;
  };
  const item = s.items[0].id;

  // Edit + finish in one write: two entries, the finish last.
  write([{ op: "update_item", id: item, fields: { note: "a" } }, { op: "mark_finished" }]);
  assert.deepEqual(s.history.slice(-2).map((e) => e.changes.includes(FINISHED)), [false, true]);
  // Finishing again with nothing changed is refused; with a change first (same batch or earlier) it's allowed.
  assert.throws(() => write([{ op: "mark_finished" }]), (e) => e instanceof PatchError && e.code === "no_changes");
  write([{ op: "update_item", id: item, fields: { note: "b" } }]);
  write([{ op: "mark_finished" }]);
  assert.throws(() => write([{ op: "mark_finished" }]), PatchError);
  write([{ op: "update_item", id: item, fields: { note: "c" } }, { op: "mark_finished" }]);
  assert.equal(s.history.filter((e) => e.changes.includes(FINISHED)).length, 3);
  // All within 60 s from one source, yet every finish stands alone.
  const groups = groupHistory(s.history);
  for (const g of groups) if (g.some((e) => e.changes.includes(FINISHED))) assert.equal(g.length, 1);
  assert.deepEqual(groups.map((g) => g.length), [1, 1, 1, 1, 1, 2]); // newest first; "Created" and the first edit group
});
