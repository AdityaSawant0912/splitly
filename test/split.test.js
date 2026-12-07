import { test } from "node:test";
import assert from "node:assert/strict";
import { itemTotals, defaultWeights, split, money, summary, validate } from "../src/split.js";
import costco from "../src/receipts/costco-1206.js";

const sum = (xs) => xs.reduce((a, b) => a + b, 0);
// shares by person index -> { personId: shares }
const P = (arr) => Object.fromEntries(costco.people.map((p, k) => [p.id, arr[k]]));

test("reference receipt totals", () => {
  const t = itemTotals(costco);
  assert.equal(t.taxBase, 183.23);
  assert.equal(t.subtotal, 302.32);
  assert.equal(t.tax, 16.03);
  assert.equal(t.receiptTotal, 318.35);
  assert.equal(t.grandTotal, 389.35);
  assert.equal(t.extras.length, 1);
});

test("item taxes sum to receipt tax", () => {
  const taxes = sum(itemTotals(costco).items.map((i) => i.tax));
  assert.ok(Math.abs(taxes - 16.03) < 0.005);
});

test("default weights split exactly five ways", () => {
  const r = split(costco, defaultWeights(costco));
  assert.equal(sum(r.cents), 38935);
  assert.deepEqual(r.cents, [7787, 7787, 7787, 7787, 7787]);
  assert.deepEqual(r.counts, [18, 18, 18, 18, 18]);
  assert.equal(r.unassigned, 0);
  assert.ok(r.labels[0].includes("Tide Pods (1/5)"));
});

test("removing a person splits the item among the rest", () => {
  const w = defaultWeights(costco);
  w.mem = P([0, 1, 1, 1, 1]);
  const r = split(costco, w);
  assert.equal(sum(r.cents), 38935);
  assert.equal(r.counts[0], 17);
  assert.equal(r.cents[0], 7787 - 1420); // loses his $14.20 fifth
  assert.equal(r.cents[1] - r.cents[0], 1775); // others pay $17.75 quarter on top of the shared rest
  assert.ok(r.labels[1].includes("Membership fee (1/4)"));
});

test("uneven and solo labels", () => {
  const w = defaultWeights(costco);
  w.tira = P([2, 1, 0, 0, 0]);
  w.pine = P([0, 0, 3, 0, 0]);
  const r = split(costco, w);
  assert.ok(r.labels[0].includes("Tiramisu (2/3)"));
  assert.ok(r.labels[1].includes("Tiramisu (1/3)"));
  assert.ok(r.labels[2].includes("Pineapple"));
  assert.equal(sum(r.cents), 38935);
});

test("nobody on an item makes it unassigned", () => {
  const w = defaultWeights(costco);
  w.mem = P([0, 0, 0, 0, 0]);
  const r = split(costco, w);
  assert.equal(r.unassigned, 71);
  assert.equal(sum(r.cents), 38935 - 7100);
});

test("cents always add up exactly (random weights)", () => {
  let seed = 42;
  const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let run = 0; run < 500; run++) {
    const w = Object.fromEntries(costco.items.map((i) => [i.id, P(costco.people.map(() => Math.floor(rand() * 4)))]));
    const r = split(costco, w);
    assert.equal(sum(r.cents), Math.round((389.35 - r.unassigned) * 100), `run ${run}`);
    r.cents.forEach((c) => assert.ok(c >= 0));
  }
});

test("missing weights default to everyone", () => {
  assert.deepEqual(split(costco, {}).cents, split(costco, defaultWeights(costco)).cents);
});

test("bad input throws", () => {
  assert.throws(() => split(costco, { nv: { chirag: 1.5 } }), /Bad weights/);
  assert.throws(() => split(costco, { nv: { arya: -1 } }), /Bad weights/);
  assert.throws(() => itemTotals({ people: [], tax: 1, items: [{ id: "a", name: "A", price: 1 }] }), /no taxable/);
});

test("no tax field means zero tax", () => {
  const t = itemTotals({ people: [], items: [{ id: "a", name: "A", price: 5, taxable: true }] });
  assert.equal(t.items[0].total, 5);
  assert.equal(t.grandTotal, 5);
});

test("taxable extra does not take receipt tax", () => {
  const r = { ...costco, items: costco.items.map((i) => (i.extra ? { ...i, taxable: true } : i)) };
  const t = itemTotals(r);
  assert.equal(t.taxBase, 183.23);
  assert.equal(t.grandTotal, 389.35);
});

test("negative item total throws", () => {
  assert.throws(() => itemTotals({ people: [], items: [{ id: "a", name: "A", price: 1, coupon: 2 }] }), /negative/);
});

test("money formats dollars", () => {
  assert.equal(money(77.87), "$77.87");
  assert.equal(money(0), "$0.00");
});

test("summary text for the group chat", () => {
  const t = summary(costco, defaultWeights(costco), 1).split("\n");
  assert.equal(t[0], "Costco split — total $389.35 (paid by Aditya)");
  assert.equal(t[1], "");
  assert.equal(t[2], "Chirag: $77.87");
  assert.ok(t[3].startsWith("  NV Protein (1/5), KS Belgian Chocolate (1/5)"));
  assert.equal(t[4], "Aditya: $77.87 (paid)");
  assert.ok(!t.includes("Aditya → Aditya: $77.87"));
  assert.deepEqual(t.slice(-5), ["Settle up:", "Chirag → Aditya: $77.87", "Mayuresh → Aditya: $77.87", "Chinmay → Aditya: $77.87", "Arya → Aditya: $77.87"]);
  assert.ok(!t.some((l) => l.startsWith("Unassigned")));
});

test("summary rejects bad payer", () => {
  assert.throws(() => summary(costco, {}, 9), /Bad payer/);
});

test("summary shows unassigned and nobody-owes", () => {
  const w = Object.fromEntries(costco.items.map((i) => [i.id, P([0, 1, 0, 0, 0])]));
  w.pine = P([0, 0, 0, 0, 0]);
  const t = summary(costco, w, 1).split("\n");
  assert.ok(t.includes("Unassigned: $2.99"));
  assert.ok(t.includes("Chirag: $0.00"));
  assert.equal(t.at(-1), "Nobody owes Aditya anything");
});

test("weights by person id: new people join, removed people are ignored", () => {
  const w = defaultWeights(costco);
  w.mem = P([0, 1, 1, 1, 1]);
  w.mem.ghost = 5; // person no longer on the receipt
  const withNew = { ...costco, people: [...costco.people, { id: "sam", name: "Sam", color: "#000" }] };
  const r = split(withNew, w);
  assert.equal(r.cents.length, 6);
  assert.equal(r.counts[5], 18); // Sam defaults to 1 share of everything
  assert.equal(sum(r.cents), 38935);
  const without = { ...costco, people: costco.people.slice(1) }; // Chirag removed
  assert.equal(sum(split(without, w).cents), 38935);
});

test("hand re-entry with fresh ids reproduces the reference split", () => {
  const ids = new Map();
  const id = (x) => ids.get(x) ?? ids.set(x, Math.random().toString(36).slice(2)).get(x);
  const typed = {
    title: "Costco", tax: 16.03,
    people: costco.people.map((p) => ({ ...p, id: id(p.id) })),
    items: costco.items.map((i) => ({ deposit: 0, coupon: 0, taxable: false, extra: false, ...i, id: id(i.id) })),
  };
  assert.deepEqual(validate(typed), []);
  assert.equal(itemTotals(typed).grandTotal, 389.35);
  assert.deepEqual(split(typed, {}).cents, split(costco, {}).cents);
});

test("validate flags bad fields", () => {
  const refs = (r) => validate(r).map((e) => e.ref);
  assert.deepEqual(validate(costco), []);
  assert.deepEqual(refs({ title: "", tax: 0, people: [], items: [] }), ["people", "items"]);
  const r = {
    tax: 1,
    people: [{ id: "a", name: " " }],
    items: [
      { id: "x", name: "", price: NaN },
      { id: "y", name: "Y", price: 2, coupon: 3 },
      { id: "z", name: "Z", price: 1, deposit: -1, taxable: true, extra: true },
    ],
  };
  assert.deepEqual(refs(r), ["person:a:name", "item:x:name", "item:x:price", "item:y:coupon", "item:z:deposit", "tax"]);
  assert.deepEqual(refs({ ...r, tax: null }).at(-1), "tax");
});
