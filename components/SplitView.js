"use client";

import { useEffect, useRef, useState } from "react";
import { itemTotals, itemWeights, split, summary, money as f } from "@/lib/split";
import { MAX_SHARES } from "@/lib/store";
import useTwoTap from "./useTwoTap";

const sum = (xs) => xs.reduce((a, b) => a + b, 0);

export default function SplitView({ S, change, share, sync }) {
  const [open, setOpen] = useState(() => new Set()); // items with the Uneven panel open
  const [msg, setMsg] = useState("");
  const [fallback, setFallback] = useState(null); // summary text when the clipboard is blocked
  const fallbackRef = useRef(null);
  useEffect(() => fallbackRef.current?.select(), [fallback]);

  const R = S.receipt;
  const people = R.people;
  const n = people.length;
  const T = itemTotals(R);
  const r = split(R, S.w);
  const amt = r.cents.map((c) => c / 100);
  const max = Math.max(...amt, 1);
  const assigned = sum(r.cents) / 100;
  const pk = Math.max(0, people.findIndex((p) => p.id === S.payer));
  const onReceipt = T.items.length - T.extras.length;
  const rate = T.taxBase ? ((T.tax / T.taxBase) * 100).toFixed(2) + "%" : "0%";

  // Any change makes a shown summary stale.
  function edit(mutate) {
    setMsg("");
    setFallback(null);
    change(mutate);
  }

  function setShares(itemId, k, value) {
    edit((s) => {
      (s.w[itemId] ??= {})[people[k].id] = Math.max(0, Math.min(MAX_SHARES, value));
    });
  }

  async function copyText(text, okMsg) {
    try {
      await navigator.clipboard.writeText(text);
      setFallback(null);
      setMsg(okMsg);
    } catch {
      setFallback(text);
      setMsg("Copy was blocked here, so select the text below and copy it.");
    }
  }

  async function onShare() {
    const link = await share();
    if (!link) return setMsg("Couldn't create a share link — sharing needs the server's database.");
    await copyText(link, "Link copied — anyone with it can see and edit this split.");
  }

  const [resetArmed, onReset] = useTwoTap(() => {
    edit((s) => {
      s.w = {};
    });
    setOpen(new Set());
    setMsg("Back to everyone sharing everything.");
  });

  return (
    <div id="split-view">
      <div className="people" id="people">
        {people.map((p, k) => (
          <div className="card" style={{ "--c": p.color }} key={p.id}>
            <div className="who">
              <i />
              <span>{p.name}</span>
            </div>
            <div className="amt mono">{f(amt[k])}</div>
            <div className="n">
              {r.counts[k]} item{r.counts[k] === 1 ? "" : "s"}
            </div>
            <div className="bar">
              <b style={{ width: `${(amt[k] / max) * 100}%` }} />
            </div>
          </div>
        ))}
      </div>
      <div className="check" id="check">
        {r.unassigned > 0 ? (
          <>
            <span className="bad">{f(r.unassigned)} not assigned to anyone</span>
            <span>
              Assigned: {f(assigned)} of {f(T.grandTotal)}
            </span>
          </>
        ) : (
          <>
            <span className="ok">Adds up to {f(assigned)}</span>
            <span>{T.extras.length ? "receipt + extras" : "receipt total"}</span>
          </>
        )}
      </div>

      <section className="settle" aria-label="Settle up">
        <div className="hd">
          <div>
            <label htmlFor="payer">Paid by</label>{" "}
            <select id="payer" value={people[pk].id} onChange={(e) => edit((s) => void (s.payer = e.target.value))}>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="btns">
            <button className="btn pri" id="copy" onClick={() => copyText(summary({ ...R, title: R.title.trim() || "Receipt" }, S.w, pk), "Copied — paste it in the group chat.")}>
              Copy summary
            </button>
            <button className="btn" id="share" onClick={onShare}>
              Share link
            </button>
            <button className="btn" id="reset" onClick={onReset}>
              {resetArmed ? "Tap again to reset" : "Reset"}
            </button>
          </div>
        </div>
        <ul className="owes" id="owes">
          {people.some((p, k) => k !== pk && r.cents[k]) ? (
            people.map((p, k) =>
              k === pk || !r.cents[k] ? null : (
                <li key={p.id}>
                  <span>
                    {p.name} owes {people[pk].name}
                  </span>
                  <span className="mono">{f(amt[k])}</span>
                </li>
              ),
            )
          ) : (
            <li>
              <span>Nobody owes {people[pk].name} anything</span>
              <span />
            </li>
          )}
        </ul>
        <div className="msg" id="msg" role="status">
          {msg}
        </div>
        <div className="sync" id="sync" role="status">
          {sync}
        </div>
        {fallback != null && <textarea id="fallback" readOnly aria-label="Summary text" value={fallback} ref={fallbackRef} />}
      </section>

      <section className="receipt" aria-labelledby="rhead">
        <h2 id="rhead">
          <span>
            {onReceipt} receipt item{onReceipt === 1 ? "" : "s"}
            {T.extras.map((e) => " + " + e.name).join("")}
          </span>
          <span className="mono">{f(T.grandTotal)}</span>
        </h2>
        <ul className="items" id="items">
          {T.items.map((i) => {
            const w = itemWeights(R, S.w, i.id);
            const total = sum(w);
            const bits = [f(i.price)];
            if (i.coupon) bits.push("−" + f(i.coupon) + " coupon");
            if (i.deposit) bits.push("+" + f(i.deposit) + " deposit");
            if (i.tax) bits.push("+" + f(i.tax) + " tax");
            const each = !total
              ? "Nobody assigned"
              : w.some((x) => x > 1)
                ? "Uneven split"
                : f(i.total / total) + " each · " + (total === n ? `all ${n}` : `${total} ${total === 1 ? "person" : "people"}`);
            const isOpen = open.has(i.id);
            const toggleOpen = () =>
              setOpen((o) => {
                const next = new Set(o);
                next.has(i.id) ? next.delete(i.id) : next.add(i.id);
                return next;
              });
            return (
              <li className={`row${total ? "" : " none"}`} data-id={i.id} key={i.id}>
                <div className="top">
                  <span className="nm">{i.name}</span>
                  <span className="tot mono">{f(i.total)}</span>
                </div>
                <div className="sub">
                  <span className="mono">{bits.join(" ")}</span>
                  <span className="each">{each}</span>
                </div>
                <div className="chips">
                  {people.map((p, k) => (
                    <button className="chip" style={{ "--c": p.color }} data-k={k} aria-pressed={w[k] > 0} key={p.id} onClick={() => setShares(i.id, k, w[k] ? 0 : 1)}>
                      {p.name}
                      {w[k] > 1 && <sup>×{w[k]}</sup>}
                    </button>
                  ))}
                  <button className="tool" data-a="all" onClick={() => edit((s) => void delete s.w[i.id])}>
                    All
                  </button>
                  <button className="tool" data-a="unev" aria-expanded={isOpen} onClick={toggleOpen}>
                    Uneven
                  </button>
                </div>
                <div className="unev" hidden={!isOpen}>
                  {people.map((p, k) => (
                    <div className="st" style={{ "--c": p.color }} key={p.id}>
                      <span>
                        <i />
                        {p.name}
                      </span>
                      <div>
                        <button data-s="-1" data-k={k} aria-label={`One less share for ${p.name}`} onClick={() => setShares(i.id, k, w[k] - 1)}>
                          −
                        </button>
                        <b className="mono">{w[k]}</b>
                        <button data-s="1" data-k={k} aria-label={`One more share for ${p.name}`} onClick={() => setShares(i.id, k, w[k] + 1)}>
                          +
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
        <div className="foot mono" id="foot">
          <Totals T={T} />
        </div>
      </section>
      <p className="note" id="note">
        Tax works out to {rate} on taxable items, charged on full price before coupons, and stays with each taxable item. Per-person amounts are
        rounded so they always add up to the exact total.{" "}
        {S.shared ? "Saved online: anyone with the link can see and edit it." : "Saved in this browser only until you share it."}
      </p>
    </div>
  );
}

export function Totals({ T }) {
  const line = (label, value, cls) => (
    <div className={cls} key={label}>
      <span>{label}</span>
      <span>{f(value)}</span>
    </div>
  );
  return (
    <>
      {line("Subtotal", T.subtotal)}
      {line("Tax", T.tax)}
      {line("Receipt total", T.receiptTotal)}
      {T.extras.map((e) => (
        <div key={e.id}>
          <span>{e.name}</span>
          <span>{f(e.total)}</span>
        </div>
      ))}
      {line("Grand total", T.grandTotal, "g")}
    </>
  );
}
