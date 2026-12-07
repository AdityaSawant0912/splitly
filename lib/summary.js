import { computeSplit, formatMoney } from "./calc.js";
import { getItemLabels } from "./labels.js";

// Plain text for a group chat.
export function summaryText(split, computed = computeSplit(split)) {
  const money = (c) => formatMoney(c, split.currency);
  const name = Object.fromEntries(split.members.map((m) => [m.id, m.name]));
  const payer = split.paidBy && name[split.paidBy];
  const label = getItemLabels(split.items);
  const lines = [`${split.title} — total ${money(computed.grandTotalCents)}${payer ? ` (paid by ${payer})` : ""}`, ""];
  computed.members.forEach((m) => {
    const on = (i) => (i.shares[m.id] ?? 0) > 0;
    const has = split.items.filter(on).map((i) => label[i.id]);
    const not = split.items.filter((i) => !on(i)).map((i) => label[i.id]);
    lines.push(`${name[m.id]}: ${money(m.owedCents)}${m.id === split.paidBy ? " (paid)" : ""}`);
    if (!not.length) lines.push("  everything");
    else if (!has.length) lines.push("  nothing");
    else lines.push(not.length < has.length ? `  everything except ${not.join(", ")}` : `  ${has.join(", ")}`);
  });
  if (computed.unassignedCents) lines.push("", `Not assigned to anyone: ${money(computed.unassignedCents)}`);
  lines.push("", "Settle up:");
  if (!payer) lines.push("Nobody is set as the payer yet.");
  else if (!computed.settleUp.length) lines.push(`Nobody owes ${payer} anything.`);
  else for (const s of computed.settleUp) lines.push(`${name[s.from]} → ${payer}: ${money(s.cents)}`);
  return lines.join("\n");
}
