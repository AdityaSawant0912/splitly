// Sidebar order: people with items by amount owed (high to low), then people with no items in member order.
// Equal amounts keep their place in `prev`, so ties never swap.
export function sortPeople(prev, members, owed, items) {
  const rank = (id) => {
    const k = prev.indexOf(id);
    return k < 0 ? prev.length + members.findIndex((m) => m.id === id) : k;
  };
  const ids = members.map((m) => m.id);
  const active = ids.filter((id) => items[id] > 0).sort((a, b) => owed[b] - owed[a] || rank(a) - rank(b));
  return [...active, ...ids.filter((id) => !(items[id] > 0))];
}
