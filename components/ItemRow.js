"use client";

// One receipt line: name and price breakdown, a round button per person, a ⋯ menu and the total.
// In quick assign the name itself becomes a button that toggles the person being assigned.
const sum = (xs) => xs.reduce((a, b) => a + b, 0);

const closeMenu = (e) => (e.currentTarget.closest("details").open = false);

export default function ItemRow({ item, row, members, initials, tag, format: f, assignee, flash, note, open, onToggleOpen, send }) {
  const w = members.map((m) => item.shares[m.id] ?? 0);
  const total = sum(w);
  const people = w.filter(Boolean).length;
  const uneven = w.some((x) => x > 1);
  const ids = { ids: [item.id] };

  const bits = [f(item.priceCents)];
  if (item.discountCents) bits.push(`− ${f(item.discountCents)} coupon`);
  if (item.depositCents) bits.push(`+ ${f(item.depositCents)} deposit`);
  if (row.taxCents) bits.push(`+ ${f(row.taxCents)} tax`);
  const each = !total ? "nobody yet" : people === 1 ? "1 person" : uneven ? `${people} people` : `${f(Math.round(row.totalCents / total))} each · ${people}`;

  const toggle = (m, on) => send({ op: "set_members", items: ids, [on ? "remove" : "add"]: [m.id] });
  const setWeight = (k, v) =>
    send({ op: "set_shares", items: ids, shares: Object.fromEntries(members.map((m, j) => [m.id, j === k ? Math.max(0, Math.min(99, v)) : w[j]])) });
  const assigned = assignee && w[members.indexOf(assignee)] > 0;

  return (
    <li className={`item${total ? "" : " none"}${flash ? " flash" : ""}`} data-id={item.id}>
      <div className="item-name">
        <div className="line">
          {assignee ? (
            <button className="nm nm-btn" style={{ "--c": assignee.color }} aria-pressed={assigned} title={item.name} onClick={() => toggle(assignee, assigned)}>
              {item.name}
            </button>
          ) : (
            <span className="nm" title={item.name}>
              {item.name}
            </span>
          )}
          {tag && <span className="tag">{tag}</span>}
          {uneven && <span className="tag">uneven</span>}
          {note && (
            <span className="just" role="status">
              {note}
            </span>
          )}
        </div>
        <div className="meta mono">{bits.join(" ")}</div>
      </div>
      <div className="circles">
        {members.map((m, k) => (
          <button
            key={m.id}
            className="circle"
            style={{ "--c": m.color }}
            aria-pressed={w[k] > 0}
            aria-label={`${w[k] ? "Remove" : "Add"} ${m.name}`}
            title={w[k] > 1 ? `${m.name} ×${w[k]}` : m.name}
            onClick={() => toggle(m, w[k] > 0)}
          >
            {initials[m.id]}
          </button>
        ))}
      </div>
      <details className="more item-more">
        <summary aria-label={`More for ${item.name}`}>⋯</summary>
        <div className="menu">
          <button onClick={(e) => (closeMenu(e), send({ op: "share_all", items: ids }))}>Everyone</button>
          <button onClick={(e) => (closeMenu(e), send({ op: "set_shares", items: ids, shares: {} }))}>Nobody</button>
          <button aria-expanded={open} onClick={(e) => (closeMenu(e), onToggleOpen())}>
            Uneven split…
          </button>
        </div>
      </details>
      <div className="price">
        <span className="tot mono">{f(row.totalCents)}</span>
        <span className="each">{each}</span>
      </div>
      {open && (
        <div className="unev">
          {members.map((m, k) => (
            <div className="st" style={{ "--c": m.color }} key={m.id}>
              <span>
                <i />
                {m.name}
              </span>
              <div>
                <button aria-label={`One less share for ${m.name}`} onClick={() => setWeight(k, w[k] - 1)}>
                  −
                </button>
                <b className="mono">{w[k]}</b>
                <button aria-label={`One more share for ${m.name}`} onClick={() => setWeight(k, w[k] + 1)}>
                  +
                </button>
              </div>
            </div>
          ))}
          <button className="tool" onClick={onToggleOpen}>
            Done
          </button>
        </div>
      )}
    </li>
  );
}
