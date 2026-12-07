// The edit timeline. Entries describe what changed by comparing the split before and after a write,
// so they read the same whether the change came from a tap, an agent's op or the API.
import { formatMoney } from "./calc.js";
import { getItemLabels } from "./labels.js";

export const HISTORY_MAX = 500; // newest kept; ponytail: older entries drop off, move to a collection if audits need everything

export const FINISHED = "Marked finished";
const isFinish = (e) => e?.changes?.includes(FINISHED);
// True when the split's latest event is a finish: finishing again needs at least one change first.
export const finishedUnchanged = (split) => isFinish(split.history?.at(-1));

const and = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function taxText(t, money) {
  if (!t || t.mode === "none") return "none";
  if (t.mode === "rate") return `${t.ratePercent}%`;
  return money(t.totalCents);
}

function sharesLine(item, before, after, members) {
  const w0 = (id) => before.shares?.[id] ?? 0;
  const w1 = (id) => after.shares?.[id] ?? 0;
  const ids = members.map((m) => m.id);
  if (ids.every((id) => w0(id) === w1(id))) return null;
  const name = (id) => members.find((m) => m.id === id).name;
  if (ids.every((id) => w1(id) === 1)) return `${item}: shared by everyone`;
  const removed = ids.filter((id) => w0(id) > 0 && !w1(id)).map(name);
  const added = ids.filter((id) => !w0(id) && w1(id) > 0).map(name);
  const reweighed = ids.filter((id) => w0(id) > 0 && w1(id) > 0 && w0(id) !== w1(id)).map((id) => `${name(id)} ×${w0(id)} → ×${w1(id)}`);
  const parts = [];
  if (removed.length && added.length) parts.push(`moved from ${and(removed)} to ${and(added)}`);
  else if (removed.length) parts.push(`removed ${and(removed)}`);
  else if (added.length) parts.push(`added ${and(added)}`);
  if (reweighed.length) parts.push(reweighed.join(", "));
  if (ids.every((id) => !w1(id))) parts.push("now nobody shares it");
  return `${item}: ${parts.join("; ")}`;
}

const ITEM_FIELDS = [
  ["priceCents", "price", "money"],
  ["discountCents", "coupon", "money"],
  ["depositCents", "deposit", "money"],
  ["kind", "kind"],
  ["rawName", "printed name"],
  ["note", "note"],
];

export function describeChanges(before, after) {
  const money = (c) => formatMoney(c, after.currency);
  const out = [];
  const memberName = (s, id) => s.members.find((m) => m.id === id)?.name;

  if (!same(before.finishedAt, after.finishedAt) && after.finishedAt) out.push(FINISHED);
  if (before.title !== after.title) out.push(`Title: "${before.title}" → "${after.title}"`);
  for (const [key, label] of [["store", "Store"], ["date", "Date"], ["currency", "Currency"]])
    if (!same(before[key], after[key])) out.push(`${label}: ${before[key] ?? "none"} → ${after[key] ?? "none"}`);
  if (before.paidBy !== after.paidBy)
    out.push(`Paid by: ${memberName(before, before.paidBy) ?? "nobody"} → ${memberName(after, after.paidBy) ?? "nobody"}`);
  if (!same(before.tax, after.tax)) out.push(`Tax: ${taxText(before.tax, money)} → ${taxText(after.tax, money)}`);
  if (!same(before.receipt, after.receipt)) out.push("Printed receipt figures updated");

  const oldMembers = new Map(before.members.map((m) => [m.id, m]));
  const newIds = new Set(after.members.map((m) => m.id));
  for (const m of after.members) {
    const was = oldMembers.get(m.id);
    if (!was) out.push(`Added ${m.name}`);
    else if (was.name !== m.name) out.push(`Renamed ${was.name} to ${m.name}`);
  }
  for (const m of before.members) if (!newIds.has(m.id)) out.push(`Removed ${m.name}`);

  const oldLabels = getItemLabels(before.items);
  const newLabels = getItemLabels(after.items);
  const oldItems = new Map(before.items.map((i) => [i.id, i]));
  const newItemIds = new Set(after.items.map((i) => i.id));
  for (const i of before.items) if (!newItemIds.has(i.id)) out.push(`Removed item "${oldLabels[i.id]}"`);
  const shareLines = [];
  for (const i of after.items) {
    const was = oldItems.get(i.id);
    const label = newLabels[i.id];
    if (!was) {
      out.push(`Added item "${label}" (${money(i.priceCents)}${i.kind === "fee" ? ", fee" : ""})`);
      continue;
    }
    if (was.name !== i.name) out.push(`Renamed "${was.name}" to "${i.name}"`);
    for (const [key, what, type] of ITEM_FIELDS)
      if (!same(was[key], i[key]))
        out.push(`${label}: ${what} ${type === "money" ? money(was[key] ?? 0) : (was[key] ?? "none")} → ${type === "money" ? money(i[key] ?? 0) : (i[key] ?? "none")}`);
    if (was.taxable !== i.taxable) out.push(`${label}: ${i.taxable ? "now taxable" : "no longer taxable"}`);
    // Shares only for people still in the split; a removed person is already one line above.
    const line = sharesLine(label, was, i, after.members.filter((m) => oldMembers.has(m.id)));
    if (line) shareLines.push(line);
  }
  // Reset: one line instead of one per item.
  const everyoneEverywhere = after.items.every((i) => after.members.every((m) => (i.shares?.[m.id] ?? 0) === 1));
  if (shareLines.length > 1 && everyoneEverywhere) out.push("Reset: everyone shares every item");
  else out.push(...shareLines);
  return out;
}

export const historyEntry = (at, version, via, changes) => ({ at, version, via, changes });

// One write's entries. A finish is always its own event, after the edits made in the same write.
export function historyEntries(at, version, via, changes) {
  const edits = changes.filter((c) => c !== FINISHED);
  return [...(edits.length ? [historyEntry(at, version, via, edits)] : []), ...(edits.length < changes.length ? [historyEntry(at, version, via, [FINISHED])] : [])];
}

export const appendHistory = (history = [], ...entries) => [...history, ...entries].slice(-HISTORY_MAX);

// Newest first. Back-to-back entries from the same source less than 60 s apart form one group,
// so a burst of taps reads as one row. A finish never groups. Each group lists its entries newest first.
export function groupHistory(history = [], gapMs = 60_000) {
  const groups = [];
  for (const e of history) {
    const g = groups.at(-1);
    const last = g?.at(-1);
    if (last && !isFinish(last) && !isFinish(e) && last.via === e.via && Date.parse(e.at) - Date.parse(last.at) < gapMs) g.push(e);
    else groups.push([e]);
  }
  return groups.reverse().map((g) => g.reverse());
}
