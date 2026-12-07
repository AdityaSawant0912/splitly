// computeSplit: every derived number for a stored split, in integer cents. Pure; runs on the server and in the page.

const sum = (xs) => xs.reduce((a, b) => a + b, 0);
export const ADJUSTMENT = "Receipt adjustment";

// Integers that add up exactly to `target`: floor each exact value, then hand the leftover cents
// to the biggest fractional remainders. Ties go to the earlier part.
export function largestRemainder(exacts, target) {
  const out = exacts.map((x) => Math.floor(x + 1e-9));
  let left = target - sum(out);
  if (left === 0) return out;
  const order = exacts.map((x, i) => [x - out[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  // Normally 0 < left < parts. The loops only guard against float drift.
  for (let j = 0; left > 0; j = (j + 1) % order.length, left--) out[order[j][1]]++;
  for (let j = order.length - 1; left < 0; j = (j - 1 + order.length) % order.length) {
    const k = order[j][1];
    if (out[k] > 0) {
      out[k]--;
      left++;
    }
  }
  return out;
}

export function formatMoney(cents, currency = "USD") {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}

function itemTaxes(items, tax, warn) {
  const zero = items.map(() => 0);
  if (!tax || tax.mode === "none") return zero;
  const base = (i) => (!i.taxable ? 0 : tax.basis === "post_discount" ? i.priceCents - i.discountCents : i.priceCents);
  if (tax.mode === "rate") {
    const exact = items.map((i) => (base(i) * tax.ratePercent) / 100);
    return largestRemainder(exact, Math.round(sum(exact)));
  }
  // allocate
  let bases = items.map(base);
  if (tax.totalCents > 0 && sum(bases) === 0) {
    bases = items.map((i) => i.priceCents);
    warn("tax_no_taxable_items", "Tax is set but no item is marked taxable, so it was spread over all items by price. Mark the taxable lines.");
    if (sum(bases) === 0) return zero;
  }
  const total = sum(bases);
  return total ? largestRemainder(bases.map((b) => (tax.totalCents * b) / total), tax.totalCents) : zero;
}

export function computeSplit(split) {
  const { members, items, receipt = {}, currency = "USD" } = split;
  const money = (c) => formatMoney(c, currency);
  const checks = [];
  const check = (code, level, message, expectedCents, actualCents) =>
    checks.push({ code, level, message, ...(expectedCents != null && { expectedCents, actualCents }) });
  const warn = (code, message) => check(code, "warn", message);

  const taxes = itemTaxes(items, split.tax, warn);
  const totals = items.map((i, k) => i.priceCents - i.discountCents + i.depositCents + taxes[k]);
  const grandTotalCents = sum(totals);

  const exact = members.map(() => 0);
  const itemCount = members.map(() => 0);
  let unassignedCents = 0;
  const unassignedNames = [];
  const itemRows = items.map((item, k) => {
    const w = members.map((m) => item.shares?.[m.id] ?? 0);
    const W = sum(w);
    const perMember = {};
    if (!W) {
      unassignedCents += totals[k];
      unassignedNames.push(item.name);
    } else
      w.forEach((x, j) => {
        if (!x) return;
        const v = (totals[k] * x) / W;
        perMember[members[j].id] = v;
        exact[j] += v;
        itemCount[j]++;
      });
    return { id: item.id, taxCents: taxes[k], totalCents: totals[k], perMember };
  });

  // Rounded once, at the end, so nobody pays for rounding they didn't cause.
  const owed = largestRemainder(exact, grandTotalCents - unassignedCents);

  const receiptItems = items.filter((i) => i.kind !== "fee");
  const subtotalCents = sum(receiptItems.map((i) => i.priceCents - i.discountCents + i.depositCents));
  const taxCents = sum(taxes);
  const feesCents = sum(items.map((i, k) => (i.kind === "fee" ? totals[k] : 0)));
  const receiptTotalCents = grandTotalCents - feesCents;

  if (receipt.subtotalCents != null) {
    const off = subtotalCents - receipt.subtotalCents;
    if (off)
      check(
        "subtotal_mismatch",
        "warn",
        `Items sum to ${money(subtotalCents)} but the receipt subtotal is ${money(receipt.subtotalCents)} (off by ${money(Math.abs(off))}). ${
          off < 0 ? "A line may be missing or a price misread." : "A line may be duplicated, a coupon missed, or a price misread."
        }`,
        receipt.subtotalCents,
        subtotalCents,
      );
    else check("subtotal_mismatch", "ok", `Items match the printed subtotal of ${money(subtotalCents)}.`, receipt.subtotalCents, subtotalCents);
  }
  if (split.tax?.mode === "rate" && receipt.taxCents != null) {
    const taxableCount = items.filter((i) => i.taxable).length;
    const off = taxCents - receipt.taxCents;
    if (Math.abs(off) > taxableCount)
      check(
        "tax_mismatch",
        "warn",
        `Tax at ${split.tax.ratePercent}% comes to ${money(taxCents)} but the receipt says ${money(receipt.taxCents)} (off by ${money(Math.abs(off))}). Check the taxable flags, the rate, or the basis (pre_discount vs post_discount), or use tax mode allocate with the printed amount.`,
        receipt.taxCents,
        taxCents,
      );
    else check("tax_mismatch", "ok", `Tax matches the printed ${money(receipt.taxCents)}.`, receipt.taxCents, taxCents);
  }
  if (receipt.totalCents != null) {
    const off = receiptTotalCents - receipt.totalCents;
    if (off)
      check(
        "total_mismatch",
        "warn",
        `Items plus tax come to ${money(receiptTotalCents)} but the receipt total is ${money(receipt.totalCents)} (off by ${money(Math.abs(off))}). Check the tax amount, deposits and coupons.`,
        receipt.totalCents,
        receiptTotalCents,
      );
    else check("total_mismatch", "ok", `Matches the printed total of ${money(receipt.totalCents)}.`, receipt.totalCents, receiptTotalCents);
  }
  if (receipt.itemCount != null) {
    // ponytail: the page's "Receipt adjustment" line isn't printed on the receipt; a kind of its own if more such lines appear
    const n = receiptItems.filter((i) => i.name !== ADJUSTMENT).length;
    if (n !== receipt.itemCount)
      check(
        "item_count_mismatch",
        "warn",
        `${n} items were sent but the receipt counts ${receipt.itemCount}. ${n < receipt.itemCount ? "A line may be missing; keep repeated lines as separate items." : "A line may be duplicated, or a coupon/deposit line was sent as an item."}`,
      );
    else check("item_count_mismatch", "ok", `Item count matches the printed ${n}.`);
  }
  if (unassignedNames.length)
    check(
      "unassigned",
      "warn",
      `${unassignedNames.length} item${unassignedNames.length === 1 ? " has" : "s have"} nobody sharing ${money(unassignedCents)}: ${unassignedNames.join(", ")}. Assign them with set_members, set_shares or share_all.`,
    );

  const payer = members.findIndex((m) => m.id === split.paidBy);
  const settleUp = payer < 0 ? [] : members.flatMap((m, j) => (j !== payer && owed[j] > 0 ? [{ from: m.id, to: split.paidBy, cents: owed[j] }] : []));

  return {
    items: itemRows,
    members: members.map((m, j) => ({ id: m.id, owedCents: owed[j], itemCount: itemCount[j] })),
    subtotalCents,
    taxCents,
    feesCents,
    receiptTotalCents,
    grandTotalCents,
    unassignedCents,
    settleUp,
    checks,
  };
}
