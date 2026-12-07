"use client";

// /new: create a split by hand. Items are pasted or typed one per line ("Paneer 6.99"), then fine-tuned in the table.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { LIMITS } from "@/lib/config";
import { formatMoney } from "@/lib/calc";
import { remember } from "@/lib/recent";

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

  // One person per name, ignoring case ("Arya, arya" is one Arya).
  const members = [...new Map(names.split(/[,\n]/).map((s) => s.trim()).filter(Boolean).map((n) => [n.toLowerCase(), n])).values()];

  function onLines(text) {
    setLines(text);
    const parsed = parseLines(text);
    // Keep taxable / fee choices for lines that didn't change.
    setItems(parsed.items.map((it, k) => (items[k]?.name === it.name && items[k]?.priceCents === it.priceCents ? items[k] : it)));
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

  return (
    <form className="edit newsplit" onSubmit={submit} noValidate>
      <h1>Start a split</h1>
      <label>
        Title
        <input value={title} maxLength={LIMITS.title} placeholder="Costco run" onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label>
        Who&apos;s splitting (names, separated by commas)
        <input value={names} placeholder="Chirag, Aditya, Arya" onChange={(e) => setNames(e.target.value)} />
      </label>
      <label>
        Items, one per line: name then price. Add A or T after the price for taxable lines.
        <textarea rows={8} value={lines} placeholder={"KS Paneer 6.99\nTide Pods 29.99 A\nPineapple 2.99"} onChange={(e) => onLines(e.target.value)} />
      </label>
      {bad.length > 0 && <p className="err">Can&apos;t read line {bad.join(", ")}: write the name, then the price.</p>}
      {items.length > 0 && (
        <table className="items-table">
          <thead>
            <tr>
              <th>Item</th>
              <th>Price</th>
              <th>Taxable</th>
              <th title="Not on the receipt, like a membership or tip">Fee</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it, k) => (
              <tr key={k}>
                <td>{it.name}</td>
                <td className="mono">{formatMoney(it.priceCents)}</td>
                <td>
                  <input type="checkbox" aria-label={`${it.name} is taxable`} checked={it.taxable} onChange={(e) => setItem(k, { taxable: e.target.checked })} />
                </td>
                <td>
                  <input type="checkbox" aria-label={`${it.name} is a fee`} checked={it.kind === "fee"} onChange={(e) => setItem(k, { kind: e.target.checked ? "fee" : "item" })} />
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td>{items.length} items</td>
              <td className="mono">{formatMoney(subtotal)}</td>
              <td colSpan={2} />
            </tr>
          </tfoot>
        </table>
      )}
      <label>
        Tax on the receipt (optional)
        <input inputMode="decimal" value={tax} placeholder="16.03" onChange={(e) => setTax(e.target.value)} />
      </label>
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
      <div className="btns">
        <button className="btn pri" type="submit" disabled={busy}>
          {busy ? "Creating…" : "Create split"}
        </button>
      </div>
    </form>
  );
}
