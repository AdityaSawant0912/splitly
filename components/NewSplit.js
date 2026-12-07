"use client";

// /new: create a split by hand. Items are pasted or typed one per line ("Paneer 6.99"), then fine-tuned in the table.
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LIMITS } from "@/lib/config";
import { formatMoney } from "@/lib/calc";
import { remember } from "@/lib/recent";
import { colorAt } from "@/lib/agentIds";
import { getInitials } from "@/lib/labels";
import "./NewSplit.css";

// "KS Paneer 6.99", "Tide Pods $29.99 A" (a trailing A, T or Y marks it taxable, as receipts print it).
const LINE = /^(.+?)\s+\$?(\d{1,6}(?:\.\d{1,2})?)(?:\s+([ATYatyN]))?$/;
const toCents = (s) => Math.round(parseFloat(s) * 100);

export function parseLines(text) {
  const items = [];
  const bad = [];
  text.split("\n").forEach((raw, k) => {
    const line = raw.trim();
    if (!line) return;
    const m = LINE.exec(line);
    if (!m) bad.push(k + 1);
    else items.push({ name: m[1].slice(0, LIMITS.itemName), priceCents: toCents(m[2]), taxable: /[aty]/i.test(m[3] ?? ""), kind: "item" });
  });
  return { items, bad };
}

export default function NewSplit() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [names, setNames] = useState("");
  const [lines, setLines] = useState("");
  const [items, setItems] = useState([]);
  const [bad, setBad] = useState([]);
  const [tax, setTax] = useState("");
  const [everyone, setEveryone] = useState(true);
  const [paidBy, setPaidBy] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lastParse = useRef([]);

  // One person per name, ignoring case ("Arya, arya" is one Arya).
  const members = [...new Map(names.split(/[,\n]/).map((s) => s.trim()).filter(Boolean).map((n) => [n.toLowerCase(), n])).values()];

  function onLines(text) {
    setLines(text);
    const parsed = parseLines(text);
    // Keep taxable / fee choices for lines that didn't change (a newly typed "A" is a change).
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    setItems(parsed.items.map((it, k) => (items[k] && same(lastParse.current[k], it) ? items[k] : it)));
    lastParse.current = parsed.items;
    setBad(parsed.bad);
  }
  const setItem = (k, patch) => setItems((xs) => xs.map((x, j) => (j === k ? { ...x, ...patch } : x)));

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (members.length < 2) return setError("Add at least two names.");
    if (!items.length) return setError("Add at least one item.");
    if (bad.length) return setError(`Fix line ${bad.join(", ")}: write the name, then the price.`);
    const taxCents = tax.trim() ? toCents(tax) : 0;
    if (Number.isNaN(taxCents) || taxCents < 0) return setError("Tax should be an amount like 16.03.");
    const body = {
      title: title.trim() || "Shared receipt",
      members,
      items,
      tax: taxCents ? { mode: "allocate", totalCents: taxCents } : { mode: "none" },
      defaultShares: everyone ? "everyone" : "none",
      ...(paidBy && { paidBy }),
    };
    setBusy(true);
    try {
      const res = await fetch("/api/splits", { method: "POST", headers: { "content-type": "application/json", "x-splitly-via": "web" }, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.details?.[0] ? `${data.error.details[0].path.join(".")}: ${data.error.details[0].message}` : data?.error?.message);
      remember({ id: data.id, title: data.split.title, people: data.split.members.length });
      router.push(`/s/${data.id}`);
    } catch (err) {
      setError(err.message || "Couldn't create the split. Check your connection and try again.");
      setBusy(false);
    }
  }

  const subtotal = items.reduce((a, i) => a + i.priceCents, 0);
  const taxCents = tax.trim() && !Number.isNaN(toCents(tax)) ? Math.max(0, toCents(tax)) : 0;
  const people = members.map((name, k) => ({ id: String(k), name, color: colorAt(k) }));
  const initials = getInitials(people);
  const f = (c) => formatMoney(c);

  return (
    <form className="edit ns" id="new-split" onSubmit={submit} noValidate>
      <h1 className="stitle">Start a split</h1>
      <p className="lede">Type or paste the receipt. Everyone can change who shares what after it&apos;s made.</p>
      <div className="ns-cols">
        <div className="ns-main">
          <section className="ns-card" aria-labelledby="ns-who">
            <h2 id="ns-who">Title and people</h2>
            <label>
              Title
              <input value={title} maxLength={LIMITS.title} placeholder="Costco run" onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label>
              Who&apos;s splitting (names, separated by commas)
              <input value={names} placeholder="Chirag, Aditya, Arya" onChange={(e) => setNames(e.target.value)} />
            </label>
            {people.length > 0 && (
              <ul className="ns-people" aria-label="People">
                {people.map((m) => (
                  <li key={m.id} style={{ "--c": m.color }}>
                    <b aria-hidden="true">{initials[m.id]}</b>
                    {m.name}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="ns-card ns-items" aria-labelledby="ns-items">
            <h2 id="ns-items">
              <span>Items</span>
              {items.length > 0 && (
                <span className="mono">
                  {items.length} · {f(subtotal)}
                </span>
              )}
            </h2>
            <label>
              One per line: name then price. Add A or T after the price for taxable lines.
              <textarea rows={8} value={lines} placeholder={"KS Paneer 6.99\nTide Pods 29.99 A\nPineapple 2.99"} onChange={(e) => onLines(e.target.value)} />
            </label>
            {bad.length > 0 && <p className="err">Can&apos;t read line {bad.join(", ")}: write the name, then the price.</p>}
            {items.length > 0 && (
              <ul className="ns-list">
                {items.map((it, k) => (
                  <li key={k}>
                    <span className="nm" title={it.name}>
                      {it.name}
                    </span>
                    <button type="button" className="ns-tog" aria-pressed={it.taxable} onClick={() => setItem(k, { taxable: !it.taxable })}>
                      Taxable
                    </button>
                    <button
                      type="button"
                      className="ns-tog"
                      aria-pressed={it.kind === "fee"}
                      title="Not on the receipt, like a membership or tip"
                      onClick={() => setItem(k, { kind: it.kind === "fee" ? "item" : "fee" })}
                    >
                      Fee
                    </button>
                    <span className="mono price">{f(it.priceCents)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="ns-card" aria-labelledby="ns-tax">
            <h2 id="ns-tax">Tax</h2>
            <label>
              Tax printed on the receipt (optional). It&apos;s spread over the taxable lines.
              <input inputMode="decimal" value={tax} placeholder="16.03" onChange={(e) => setTax(e.target.value)} />
            </label>
          </section>
        </div>

        <aside className="ns-side" aria-label="Summary">
          <div className="ns-card">
            <h2>Summary</h2>
            <div className="ns-sum mono">
              <div>
                <span>{items.length} item{items.length === 1 ? "" : "s"}</span>
                <span>{f(subtotal)}</span>
              </div>
              <div>
                <span>Tax</span>
                <span>{f(taxCents)}</span>
              </div>
              <div className="g">
                <span>Total</span>
                <span>{f(subtotal + taxCents)}</span>
              </div>
            </div>
            <label>
              Paid by
              <select value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
                <option value="">Choose later</option>
                {members.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <label className="chk">
              <input type="checkbox" checked={everyone} onChange={(e) => setEveryone(e.target.checked)} />
              Everyone shares every item to start (untick to assign each item yourself)
            </label>
            <p className="err" role="alert">
              {error}
            </p>
            <button className="btn pri ns-go" type="submit" disabled={busy}>
              {busy ? "Creating…" : "Create split"}
            </button>
          </div>
        </aside>
      </div>
    </form>
  );
}
