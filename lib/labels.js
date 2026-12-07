// Names that tell same-named things apart. Pure: used by the page, the timeline and the copied summary.

// { itemId: "2 of 2" } for items that share their name with another item, in receipt order.
export function dupTags(items) {
  const groups = Map.groupBy(items, (i) => i.name);
  const out = {};
  for (const g of groups.values()) if (g.length > 1) g.forEach((i, k) => (out[i.id] = `${k + 1} of ${g.length}`));
  return out;
}

// { itemId: "Fresh Ginger Root (2 of 2)" }; unique names stay as they are.
export function getItemLabels(items) {
  const tags = dupTags(items);
  return Object.fromEntries(items.map((i) => [i.id, tags[i.id] ? `${i.name} (${tags[i.id]})` : i.name]));
}

// { memberId: "A" }. People who share a first letter get it plus their first letter that differs
// from the others at the same position: Chinmay "Cn", Chirag "Cr".
export function getInitials(members) {
  const first = (m) => (m.name.trim()[0] ?? "?").toUpperCase();
  const groups = Map.groupBy(members, first);
  return Object.fromEntries(
    members.map((m) => {
      const g = groups.get(first(m));
      if (g.length < 2) return [m.id, first(m)];
      const name = m.name.trim().toLowerCase();
      const others = g.filter((o) => o !== m).map((o) => o.name.trim().toLowerCase());
      const k = [...name].findIndex((c, i) => i > 0 && /\p{L}|\d/u.test(c) && others.every((o) => o[i] !== c));
      return [m.id, first(m) + (k > 0 ? name[k] : String(g.indexOf(m) + 1))];
    }),
  );
}
