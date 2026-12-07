"use client";

// The /s/{id} page. The server owns the split; every tap is a named op that shows at once
// (applied locally) and is sent as one PATCH per 300 ms burst. Polls every 4 s for other people's changes.
// initial.demo: the example at /s/demo; changes stay in this tab and nothing is sent.
import { useEffect, useRef, useState } from "react";
import { computeSplit, formatMoney } from "@/lib/calc";
import { applyOps } from "@/lib/patch";
import { summaryText } from "@/lib/summary";
import { appendHistory, describeChanges, historyEntry } from "@/lib/history";
import { remember } from "@/lib/recent";
import useTwoTap from "./useTwoTap";

const BATCH_MS = 300;
const POLL_MS = 4000;
const JSON_WEB = { "content-type": "application/json", "x-splitly-via": "web" }; // timeline says "on the page"
const sum = (xs) => xs.reduce((a, b) => a + b, 0);

// Server copy plus the ops not yet confirmed. An op that no longer applies (someone removed the item) is dropped.
function withPending(split, ops) {
  try {
    return applyOps(split, ops);
  } catch {
    return split;
  }
}

export default function SplitClient({ initial }) {
  const id = initial.id;
  const base = useRef(initial); // last view confirmed by the server
  const pending = useRef([]); // ops shown but not yet saved
  const inflight = useRef(false);
  const timer = useRef(null);
  const [, rerender] = useState(0);
  const refresh = () => rerender((n) => n + 1);

  const [open, setOpen] = useState(() => new Set());
  const [msg, setMsg] = useState("");
  const [status, setStatus] = useState("");
  const [flash, setFlash] = useState(() => new Set());
  const [fallback, setFallback] = useState(null);
  const fallbackRef = useRef(null);
  useEffect(() => fallbackRef.current?.select(), [fallback]);

  const api = (path = "", init) => fetch(`/api/splits/${id}${path}`, { cache: "no-store", ...init });

  // Highlight rows that someone else changed.
  function adopt(view, fromOthers) {
    if (fromOthers) {
      const before = new Map(base.current.split.items.map((i) => [i.id, JSON.stringify(i)]));
      const changed = view.split.items.filter((i) => before.get(i.id) !== JSON.stringify(i)).map((i) => i.id);
      setFlash(new Set(changed));
      setStatus("Updated");
      setTimeout(() => {
        setFlash(new Set());
        setStatus((s) => (s === "Updated" ? "" : s));
      }, 1500);
    }
    base.current = view;
    refresh();
  }

  async function flush() {
    timer.current = null;
    if (inflight.current || !pending.current.length) return;
    inflight.current = true;
    const ops = pending.current.slice();
    const send = () => api("", { method: "PATCH", headers: JSON_WEB, body: JSON.stringify({ ifVersion: base.current.version, ops }) });
    try {
      let res = await send();
      if (res.status === 409) {
        // Someone else saved first: take their copy, re-apply ours on top, try once more.
        const fresh = await api();
        if (fresh.ok) adopt(await fresh.json(), true);
        res = await send();
      }
      pending.current = pending.current.slice(ops.length);
      if (res.ok) {
        adopt(await res.json(), false);
        setStatus("");
      } else {
        if (res.status === 409) {
          const fresh = await api();
          if (fresh.ok) adopt(await fresh.json(), false);
          setStatus("Someone else changed this — refreshed");
        } else setStatus((await res.json().catch(() => null))?.error?.message ?? "Couldn't save that change.");
        refresh();
      }
    } catch {
      setStatus("Offline — will retry");
      timer.current = setTimeout(flush, 3000);
    } finally {
      inflight.current = false;
      if (pending.current.length && !timer.current) timer.current = setTimeout(flush, BATCH_MS);
    }
  }

  function send(...ops) {
    setMsg("");
    setFallback(null);
    if (initial.demo) {
      // Same engine and timeline as the server, kept in memory.
      const { split, version } = base.current;
      const now = new Date();
      const next = applyOps(split, ops, now);
      const changes = describeChanges(split, next);
      if (changes.length) next.history = appendHistory(split.history, historyEntry(now.toISOString(), version + 1, "web", changes));
      base.current = { ...base.current, version: version + 1, split: next };
      return refresh();
    }
    pending.current.push(...ops);
    refresh();
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, BATCH_MS);
  }

  useEffect(() => {
    if (initial.demo) return;
    remember({ id, title: base.current.split.title, people: base.current.split.members.length });
    let stopped = false;
    const poll = async () => {
      if (stopped || document.hidden || inflight.current || pending.current.length) return;
      try {
        const res = await api(`?sinceVersion=${base.current.version}`);
        if (res.status === 200 && !stopped && !pending.current.length && !inflight.current) {
          const view = await res.json();
          if (view.version > base.current.version) adopt(view, true);
        }
      } catch {}
    };
    const iv = setInterval(poll, POLL_MS);
    const onVisible = () => !document.hidden && poll();
    document.addEventListener("visibilitychange", onVisible);
    // Leaving with unsaved taps: send them.
    const onHide = () => {
      if (!pending.current.length) return;
      fetch(`/api/splits/${id}`, { method: "PATCH", keepalive: true, headers: JSON_WEB, body: JSON.stringify({ ops: pending.current }) });
      pending.current = [];
    };
    window.addEventListener("pagehide", onHide);
    return () => {
      stopped = true;
      clearInterval(iv);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pagehide", onHide);
      onHide();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const S = withPending(base.current.split, pending.current);
  const C = computeSplit(S);
  const f = (c) => formatMoney(c, S.currency);
  const members = S.members;
  const n = members.length;
  const owed = C.members.map((m) => m.owedCents);
  const max = Math.max(...owed, 1);
  const assigned = sum(owed);
  const payer = members.find((m) => m.id === S.paidBy);
  const warns = C.checks.filter((c) => c.level === "warn" && c.code !== "unassigned");
  const fees = S.items.filter((i) => i.kind === "fee");
  const onReceipt = S.items.length - fees.length;
  const row = Object.fromEntries(C.items.map((r) => [r.id, r]));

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

  const [resetArmed, onReset] = useTwoTap(() => {
    send({ op: "reset_shares" });
    setOpen(new Set());
    setMsg("Back to everyone sharing everything.");
  });

  return (
    <div id="split-view">
      <h1 className="stitle">{S.title}</h1>
      <p className="lede">
        {[S.store, S.date, `${onReceipt} item${onReceipt === 1 ? "" : "s"}`, `${n} people`].filter(Boolean).join(" · ")}
      </p>
      <div className="split-cols">
      <aside className="split-side" aria-label="Totals">
      <div className="people" id="people">
        {members.map((m, k) => (
          <div className="card" style={{ "--c": m.color }} key={m.id}>
            <div className="who">
              <i />
              <span>{m.name}</span>
            </div>
            <div className="amt mono">{f(owed[k])}</div>
            <div className="n">
              {C.members[k].itemCount} item{C.members[k].itemCount === 1 ? "" : "s"}
            </div>
            <div className="bar">
              <b style={{ width: `${(owed[k] / max) * 100}%` }} />
            </div>
          </div>
        ))}
      </div>
      <div className="check" id="check">
        {C.unassignedCents > 0 ? (
          <>
            <span className="bad">{f(C.unassignedCents)} not assigned to anyone</span>
            <span>
              Assigned: {f(assigned)} of {f(C.grandTotalCents)}
            </span>
          </>
        ) : (
          <>
            <span className="ok">Adds up to {f(assigned)}</span>
            <span>{fees.length ? "receipt + fees" : "receipt total"}</span>
          </>
        )}
      </div>

      <section className="settle" aria-label="Settle up">
        <div className="hd">
          <div>
            <label htmlFor="payer">Paid by</label>{" "}
            <select id="payer" value={payer?.id ?? ""} onChange={(e) => send({ op: "set_meta", paidBy: e.target.value })}>
              {!payer && <option value="">Choose…</option>}
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
          <div className="btns">
            <button className="btn pri" id="copy" onClick={() => copyText(summaryText(S, C), "Copied — paste it in the group chat.")}>
              Copy summary
            </button>
            <button className="btn" id="copylink" onClick={() => copyText(window.location.href.split("#")[0], "Link copied — anyone with it can see and edit this split.")}>
              Copy link
            </button>
            <button className="btn" id="reset" onClick={onReset}>
              {resetArmed ? "Tap again to reset" : "Reset"}
            </button>
            <button className="btn" id="finish" onClick={() => {
                send({ op: "mark_finished" });
                setMsg("Marked finished. Later changes still save, and the timeline shows them.");
              }}>
              Mark finished
            </button>
          </div>
        </div>
        <ul className="owes" id="owes">
          {!payer ? (
            <li>
              <span>Choose who paid to see who owes whom</span>
              <span />
            </li>
          ) : C.settleUp.length ? (
            C.settleUp.map((s) => (
              <li key={s.from}>
                <span>
                  {members.find((m) => m.id === s.from).name} owes {payer.name}
                </span>
                <span className="mono">{f(s.cents)}</span>
              </li>
            ))
          ) : (
            <li>
              <span>Nobody owes {payer.name} anything</span>
              <span />
            </li>
          )}
        </ul>
        <div className="msg" id="msg" role="status">
          {msg}
        </div>
        <div className="sync" id="sync" role="status">
          {status}
        </div>
        {S.finishedAt && (
          <div className="finished" id="finished">
            Finished <When at={S.finishedAt} />. Changes after that are flagged in the timeline below.
          </div>
        )}
        <div className="link mono">{initial.demo ? "Example: changes stay in this tab." : initial.url}</div>
        {fallback != null && <textarea id="fallback" readOnly aria-label="Copy this text" value={fallback} ref={fallbackRef} />}
      </section>
      </aside>

      <div className="split-main">
      {warns.length > 0 && (
        <div className="banner" id="banner" role="alert">
          {warns.map((w) => (
            <p key={w.code}>{w.message}</p>
          ))}
        </div>
      )}

      <section className="receipt" aria-labelledby="rhead">
        <h2 id="rhead">
          <span>
            {onReceipt} receipt item{onReceipt === 1 ? "" : "s"}
            {fees.map((e) => " + " + e.name).join("")}
          </span>
          <span className="mono">{f(C.grandTotalCents)}</span>
        </h2>
        <ul className="items" id="items">
          {S.items.map((i) => {
            const w = members.map((m) => i.shares[m.id] ?? 0);
            const total = sum(w);
            const r = row[i.id];
            const bits = [f(i.priceCents)];
            if (i.discountCents) bits.push("−" + f(i.discountCents) + " coupon");
            if (i.depositCents) bits.push("+" + f(i.depositCents) + " deposit");
            if (r.taxCents) bits.push("+" + f(r.taxCents) + " tax");
            const each = !total
              ? "Nobody assigned"
              : w.some((x) => x > 1)
                ? "Uneven split"
                : f(Math.round(r.totalCents / total)) + " each · " + (total === n ? `all ${n}` : `${total} ${total === 1 ? "person" : "people"}`);
            const isOpen = open.has(i.id);
            const toggleOpen = () =>
              setOpen((o) => {
                const next = new Set(o);
                next.has(i.id) ? next.delete(i.id) : next.add(i.id);
                return next;
              });
            const setWeight = (k, v) => {
              const shares = Object.fromEntries(members.map((m, j) => [m.id, j === k ? Math.max(0, Math.min(99, v)) : w[j]]));
              send({ op: "set_shares", items: { ids: [i.id] }, shares });
            };
            return (
              <li className={`row${total ? "" : " none"}${flash.has(i.id) ? " flash" : ""}`} data-id={i.id} key={i.id}>
                <div className="top">
                  <span className="nm">{i.name}</span>
                  <span className="tot mono">{f(r.totalCents)}</span>
                </div>
                <div className="sub">
                  <span className="mono">{bits.join(" ")}</span>
                  <span className="each">{each}</span>
                </div>
                <div className="chips">
                  {members.map((m, k) => (
                    <button
                      className="chip"
                      style={{ "--c": m.color }}
                      data-k={k}
                      aria-pressed={w[k] > 0}
                      key={m.id}
                      onClick={() => send({ op: "set_members", items: { ids: [i.id] }, [w[k] ? "remove" : "add"]: [m.id] })}
                    >
                      {m.name}
                      {w[k] > 1 && <sup>×{w[k]}</sup>}
                    </button>
                  ))}
                  <button className="tool" data-a="all" onClick={() => send({ op: "share_all", items: { ids: [i.id] } })}>
                    All
                  </button>
                  <button className="tool" data-a="unev" aria-expanded={isOpen} onClick={toggleOpen}>
                    Uneven
                  </button>
                </div>
                <div className="unev" hidden={!isOpen}>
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
                </div>
              </li>
            );
          })}
        </ul>
        <div className="foot mono" id="foot">
          <div>
            <span>Subtotal</span>
            <span>{f(C.subtotalCents)}</span>
          </div>
          <div>
            <span>Tax</span>
            <span>{f(C.taxCents)}</span>
          </div>
          <div>
            <span>Receipt total</span>
            <span>{f(C.receiptTotalCents)}</span>
          </div>
          {fees.map((e) => (
            <div key={e.id}>
              <span>{e.name}</span>
              <span>{f(row[e.id].totalCents)}</span>
            </div>
          ))}
          <div className="g">
            <span>Grand total</span>
            <span>{f(C.grandTotalCents)}</span>
          </div>
        </div>
      </section>
      <p className="note" id="note">
        {S.tax.mode === "none"
          ? "No tax on this receipt."
          : `Tax is ${S.tax.mode === "rate" ? `${S.tax.ratePercent}%` : "the printed amount, spread"} over taxable items by their price ${
              S.tax.basis === "post_discount" ? "after" : "before"
            } coupons, and stays with each taxable item.`}{" "}
        Per-person amounts are rounded so they always add up to the exact total. Anyone with the link can see and edit this split; it updates live.
      </p>
      <Timeline history={S.history ?? []} />
      </div>
      </div>
    </div>
  );
}

// Stored in UTC, shown in the viewer's local time. The server doesn't know the viewer's zone (and
// suppressHydrationWarning would keep its text), so the first render says UTC explicitly and the
// browser swaps in local time after hydration.
function When({ at }) {
  const iso = new Date(at).toISOString();
  const utc = `${iso.replace("T", " ").slice(0, 16)} UTC`;
  const [local, setLocal] = useState(null);
  useEffect(() => setLocal(new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })), [iso]);
  return (
    <time dateTime={iso} title={utc}>
      {local ?? utc}
    </time>
  );
}

const VIA = { web: "on this page", mcp: "by an agent (MCP)", api: "through the API" };
const SHOW = 20;

// Newest first. Entries after the latest "Marked finished" are flagged so late edits stand out.
function Timeline({ history }) {
  const [all, setAll] = useState(false);
  if (!history.length) return null;
  const lastFinish = history.findLastIndex((e) => e.changes.includes("Marked finished"));
  const rows = history.map((e, k) => ({ ...e, after: lastFinish >= 0 && k > lastFinish, finish: k === lastFinish })).reverse();
  const shown = all ? rows : rows.slice(0, SHOW);
  return (
    <section className="timeline" aria-labelledby="thead">
      <h2 id="thead">Timeline</h2>
      <ol id="timeline">
        {shown.map((e) => (
          <li key={e.version} className={e.after ? "after" : e.finish ? "fin" : undefined}>
            <div className="when">
              <When at={e.at} /> · {VIA[e.via] ?? e.via} · v{e.version}
              {e.after && <span className="tag">after finish</span>}
            </div>
            <ul>
              {e.changes.map((c, j) => (
                <li key={j}>{c}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      {rows.length > SHOW && (
        <button className="tool" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${rows.length}`}
        </button>
      )}
    </section>
  );
}
