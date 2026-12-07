// Pure split math. No DOM. Amounts in dollars in, integer cents out for per-person totals.

export const money = (n) => "$" + n.toFixed(2);

const r2 = (n) => Math.round(n * 100) / 100;
const sum = (xs) => xs.reduce((a, b) => a + b, 0);

export function itemTotals(receipt) {
  const receiptTax = receipt.tax || 0;
  // Extras (e.g. membership) aren't on the till receipt, so they never carry receipt tax.
  const isTaxed = (i) => i.taxable && !i.extra;
  const taxBase = sum(receipt.items.map((i) => (isTaxed(i) ? i.price : 0)));
  if (receiptTax > 0 && !taxBase) throw new Error("Receipt has tax but no taxable items");
  const items = receipt.items.map((i) => {
    const deposit = i.deposit || 0;
    const coupon = i.coupon || 0;
    // Tax is on full price (before coupon), shared out pro rata so item taxes sum to the receipt tax.
    const tax = isTaxed(i) ? (i.price * receiptTax) / taxBase : 0;
    const total = i.price + deposit - coupon + tax;
    if (total < 0) throw new Error(`Item ${i.id} total is negative`);
    return { ...i, deposit, coupon, tax, total };
  });
  const onReceipt = items.filter((i) => !i.extra);
  const subtotal = r2(sum(onReceipt.map((i) => i.price + i.deposit - i.coupon)));
  const tax = r2(receiptTax);
  const receiptTotal = r2(subtotal + tax);
  const extras = items.filter((i) => i.extra);
  const grandTotal = r2(receiptTotal + sum(extras.map((i) => i.total)));
  return { items, taxBase: r2(taxBase), subtotal, tax, receiptTotal, extras, grandTotal };
}

// weights = { [itemId]: { [personId]: shares } }. A missing entry means 1 share, so
// people added later join every item, and keys for removed people/items are ignored.
export const defaultWeights = (receipt) =>
  Object.fromEntries(receipt.items.map((i) => [i.id, Object.fromEntries(receipt.people.map((p) => [p.id, 1]))]));

// Shares per person (by index) for one item.
export const itemWeights = (receipt, weights, itemId) => receipt.people.map((p) => weights[itemId]?.[p.id] ?? 1);

export function split(receipt, weights) {
  const n = receipt.people.length;
  const exact = Array(n).fill(0);
  const counts = Array(n).fill(0);
  const labels = Array.from({ length: n }, () => []);
  let unassigned = 0;

  for (const item of itemTotals(receipt).items) {
    const w = itemWeights(receipt, weights, item.id);
    if (!w.every((x) => Number.isInteger(x) && x >= 0)) throw new Error(`Bad weights for item ${item.id}`);
    const total = sum(w);
    if (!total) {
      unassigned += item.total;
      continue;
    }
    const first = w.find((x) => x);
    const equal = w.every((x) => x === 0 || x === first);
    w.forEach((x, k) => {
      if (!x) return;
      exact[k] += (item.total * x) / total;
      counts[k]++;
      labels[k].push(x === total ? item.name : `${item.name} (${equal ? `1/${total / x}` : `${x}/${total}`})`);
    });
  }

  // Largest remainder: floor to cents, then give leftover cents to the biggest fractions.
  const target = Math.round(sum(exact) * 100);
  const cents = exact.map((v) => Math.floor(v * 100 + 1e-6));
  let left = target - sum(cents);
  exact
    .map((v, k) => [v * 100 - cents[k], k])
    .sort((a, b) => b[0] - a[0])
    .forEach(([, k]) => {
      if (left > 0 && exact[k] > 0) {
        cents[k]++;
        left--;
      }
    });

  return { cents, counts, labels, unassigned: r2(unassigned) };
}

// Plain-text summary for the group chat.
export function summary(receipt, weights, payer) {
  const r = split(receipt, weights);
  const names = receipt.people.map((p) => p.name);
  if (!Number.isInteger(payer) || !names[payer]) throw new Error("Bad payer");
  const paid = names[payer];
  const lines = [`${receipt.title} split — total ${money(itemTotals(receipt).grandTotal)} (paid by ${paid})`, ""];
  names.forEach((name, k) => {
    lines.push(`${name}: ${money(r.cents[k] / 100)}${k === payer ? " (paid)" : ""}`);
    if (r.labels[k].length) lines.push("  " + r.labels[k].join(", "));
  });
  if (r.unassigned > 0) lines.push("", "Unassigned: " + money(r.unassigned));
  lines.push("", "Settle up:");
  const owing = names.filter((_, k) => k !== payer && r.cents[k]);
  if (!owing.length) lines.push(`Nobody owes ${paid} anything`);
  names.forEach((name, k) => {
    if (k !== payer && r.cents[k]) lines.push(`${name} → ${paid}: ${money(r.cents[k] / 100)}`);
  });
  return lines.join("\n");
}

// Field-level problems with a hand-entered receipt. [] = OK to split.
// ref: "title" | "tax" | "people" | "items" | "person:<id>:name" | "item:<id>:<field>"
export function validate(receipt) {
  const errors = [];
  const bad = (ref, msg) => errors.push({ ref, msg });
  const money = (x) => typeof x === "number" && Number.isFinite(x) && x >= 0;
  if (!receipt.people.length) bad("people", "Add at least one person");
  if (!receipt.items.length) bad("items", "Add at least one item");
  for (const p of receipt.people) if (!p.name?.trim()) bad(`person:${p.id}:name`, "Name needed");
  for (const i of receipt.items) {
    const ref = (f) => `item:${i.id}:${f}`;
    if (!i.name?.trim()) bad(ref("name"), "Name needed");
    if (!money(i.price)) bad(ref("price"), "Price must be 0 or more");
    if (i.deposit != null && !money(i.deposit)) bad(ref("deposit"), "Deposit must be 0 or more");
    if (i.coupon != null && !money(i.coupon)) bad(ref("coupon"), "Coupon must be 0 or more");
    else if (money(i.price) && i.coupon > i.price) bad(ref("coupon"), "Coupon can't be more than the price");
  }
  if (!money(receipt.tax)) bad("tax", "Tax must be 0 or more");
  else if (receipt.tax > 0 && !receipt.items.some((i) => i.taxable && !i.extra)) bad("tax", "Tax needs at least one taxable item");
  return errors;
}
