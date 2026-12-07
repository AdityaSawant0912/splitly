"use client";

// The /s/{id} page. The server owns the split; every tap is a named op that shows at once
// (applied locally) and is sent as one PATCH per 300 ms burst. Polls every 4 s for other people's changes.
// initial.demo: the example at /s/demo; changes stay in this tab and nothing is sent.
import { useEffect, useRef, useState } from "react";
import { ADJUSTMENT, computeSplit, formatMoney } from "@/lib/calc";
import { applyOps } from "@/lib/patch";
import { summaryText } from "@/lib/summary";
import { appendHistory, describeChanges, finishedUnchanged, historyEntries } from "@/lib/history";
import { remember } from "@/lib/recent";
import useTwoTap from "./useTwoTap";
import PeopleList, { TotalsStrip } from "./PeopleList";
import ItemRow from "./ItemRow";
import Timeline, { When } from "./Timeline";
import { dupTags, getInitials } from "@/lib/labels";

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
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [assignId, setAssignId] = useState(null);
  const [notes, setNotes] = useState({}); // itemId → "Chinmay added", briefly, in quick assign
  const [sheet, setSheet] = useState(false); // phones: the settle-up sheet
  const closeRef = useRef(null);
  const sheetBtnRef = useRef(null);
  const sheetWasOpen = useRef(false);
  useEffect(() => {
    if (sheet) closeRef.current?.focus();
    else if (sheetWasOpen.current) sheetBtnRef.current?.focus();
    sheetWasOpen.current = sheet;
  }, [sheet]);
  // Escape leaves quick assign.
  useEffect(() => {
    if (!assignId) return;
    const onKey = (e) => e.key === "Escape" && setAssignId(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [assignId]);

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
      if (changes.length) next.history = appendHistory(split.history, ...historyEntries(now.toISOString(), version + 1, "web", changes));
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
  // Finishing again needs a change since the last finish, saved or still pending.
  const canFinish = !finishedUnchanged(base.current.split) || describeChanges(base.current.split, S).length > 0;
  const f = (c) => formatMoney(c, S.currency);
  const members = S.members;
  const n = members.length;
  const assigned = sum(C.members.map((m) => m.owedCents));
  const payer = members.find((m) => m.id === S.paidBy);
  const warns = C.checks.filter((c) => c.level === "warn" && c.code !== "unassigned");
  const fees = S.items.filter((i) => i.kind === "fee");
  const onReceipt = S.items.length - fees.length;
  const row = Object.fromEntries(C.items.map((r) => [r.id, r]));
  const initials = getInitials(members);
  const tags = dupTags(S.items);
  const assignee = members.find((m) => m.id === assignId);

  // Filters count people on an item; they never change totals.
  const people = (i) => members.filter((m) => (i.shares[m.id] ?? 0) > 0).length;
  const FILTERS = [
    ["all", "All", () => true],
    ["shared", "Shared", (i) => people(i) > 1],
    ["one", "One person", (i) => people(i) === 1],
    ["none", "Unassigned", (i) => people(i) === 0],
  ];
  const q = query.trim().toLowerCase();
  const matches = (i) => !q || i.name.toLowerCase().includes(q) || i.rawName?.toLowerCase().includes(q);
  const test = FILTERS.find(([k]) => k === filter)[2];
  const shown = S.items.filter((i) => test(i) && matches(i));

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

  function pickAssignee(m) {
    setAssignId((cur) => (cur === m.id ? null : m.id));
  }
  // Quick assign from a name: same op as the person's circle. On phones the row says what happened.
  function sendFromName(op) {
    send(op);
    const who = assignee.name;
    const what = op.add ? `${who} added` : `${who} removed`;
    const itemId = op.items.ids[0];
    setNotes((o) => ({ ...o, [itemId]: what }));
    setTimeout(() => setNotes((o) => (o[itemId] === what ? (({ [itemId]: _, ...rest }) => rest)(o) : o)), 1500);
  }

  const mismatch = <MismatchCard warns={warns} receipt={S.receipt} payer={payer} format={f} send={send} />;

  return (
    <div id="split-view">
      <h1 className="stitle">{S.title}</h1>
      <p className="lede">{[S.store, S.date, `${onReceipt} item${onReceipt === 1 ? "" : "s"}`, `${n} people`].filter(Boolean).join(" · ")}</p>
      <TotalsStrip members={members} computed={C} format={f} />
      <div className="split-cols">
        {sheet && <div className="sheet-bg" onClick={() => setSheet(false)} />}
        <aside
          className={`split-side${sheet ? " open" : ""}`}
          aria-label="Totals and settle up"
          {...(sheet && { role: "dialog", "aria-modal": true })}
          onKeyDown={(e) => e.key === "Escape" && setSheet(false)}
        >
          <button className="tool sheet-close" ref={closeRef} onClick={() => setSheet(false)}>
            Close
          </button>
          <PeopleList members={members} computed={C} paidBy={S.paidBy} format={f} />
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

          <section className="settle" aria-labelledby="settle-h">
            <div className="hd">
              <h2 id="settle-h">Settle up</h2>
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
                      {members.find((m) => m.id === s.from).name} → {payer.name}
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
            <div className="actions">
              <button className="btn pri wide" id="copy" onClick={() => copyText(summaryText(S, C), "Copied — paste it in the group chat.")}>
                Copy summary
              </button>
              <button className="btn" id="copylink" onClick={() => copyText(window.location.href.split("#")[0], "Link copied — anyone with it can see and edit this split.")}>
                Copy link
              </button>
              <button
                className="btn"
                id="finish"
                disabled={!canFinish}
                title={canFinish ? undefined : "Nothing has changed since it was marked finished"}
                onClick={() => {
                  send({ op: "mark_finished" });
                  setMsg("Marked finished. Later changes still save, and the timeline shows them.");
                }}
              >
                Mark finished
              </button>
              {/* ponytail: native <details> as the menu; it holds one rarely used, destructive action */}
              <details className="more">
                <summary className="btn" aria-label="More actions">
                  ⋯
                </summary>
                <div className="menu">
                  <button
                    id="reset"
                    onClick={(e) => {
                      if (resetArmed) e.currentTarget.closest("details").open = false;
                      onReset();
                    }}
                  >
                    {resetArmed ? "Tap again to reset" : "Reset all shares"}
                  </button>
                </div>
              </details>
            </div>
            <div className="msg" id="msg" role="status">
              {msg}
            </div>
            {S.finishedAt && (
              <div className="finished" id="finished">
                Finished <When at={S.finishedAt} />. Changes after that are flagged in the timeline below.
              </div>
            )}
            {initial.demo && <div className="link">Example: changes stay in this tab.</div>}
            {fallback != null && <textarea id="fallback" readOnly aria-label="Copy this text" value={fallback} ref={fallbackRef} />}
          </section>
          <div className="mm-side">{mismatch}</div>
        </aside>

        <div className="split-main">
          <div className="mm-main">{mismatch}</div>
          <section className="receipt" aria-labelledby="rhead">
            <h2 id="rhead">
              <span>
                {onReceipt} receipt item{onReceipt === 1 ? "" : "s"}
                {fees.map((e) => " + " + e.name).join("")}
              </span>
              <span className="mono">{f(C.grandTotalCents)}</span>
            </h2>
            <div className="toolbar">
              <div className="filters" role="group" aria-label="Show items">
                {FILTERS.map(([k, label, t]) => (
                  <button key={k} className="filter" aria-pressed={filter === k} onClick={() => setFilter(k)}>
                    {label} <span className="mono">{S.items.filter(t).length}</span>
                  </button>
                ))}
              </div>
              <label className="search">
                <span className="sr">Search items</span>
                <input type="search" placeholder="Search items" value={query} onChange={(e) => setQuery(e.target.value)} />
              </label>
            </div>
            <div className="quick" role="group" aria-label="Quick assign">
              <span>{assignee ? `Assigning ${assignee.name}: tap item names.` : "Quick assign: pick someone, then tap item names."}</span>
              {members.map((m) => (
                <button key={m.id} className="pill" style={{ "--c": m.color }} aria-pressed={assignId === m.id} onClick={() => pickAssignee(m)}>
                  {m.name}
                </button>
              ))}
              {assignee && (
                <button className="tool" onClick={() => setAssignId(null)}>
                  Done
                </button>
              )}
            </div>
            <ul className="items" id="items">
              {shown.map((i) => (
                <ItemRow
                  key={i.id}
                  item={i}
                  row={row[i.id]}
                  members={members}
                  initials={initials}
                  tag={tags[i.id]}
                  format={f}
                  assignee={assignee}
                  flash={flash.has(i.id)}
                  note={notes[i.id]}
                  open={open.has(i.id)}
                  onToggleOpen={() =>
                    setOpen((o) => {
                      const next = new Set(o);
                      next.has(i.id) ? next.delete(i.id) : next.add(i.id);
                      return next;
                    })
                  }
                  send={(op) => (assignee && op.op === "set_members" && op[op.add ? "add" : "remove"][0] === assignee.id ? sendFromName(op) : send(op))}
                />
              ))}
            </ul>
            {!shown.length && (
              <div className="empty">
                No items match.{" "}
                <button
                  className="tool"
                  onClick={() => {
                    setFilter("all");
                    setQuery("");
                  }}
                >
                  Clear filters
                </button>
              </div>
            )}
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

      <div className="assign-bar">
        {assignee && <div className="hint">Assigning {assignee.name}: tap items to add or remove</div>}
        <div className="row">
          <div className="who" role="group" aria-label="Quick assign">
          {members.map((m) => (
            <button
              key={m.id}
              className="circle"
              style={{ "--c": m.color }}
              aria-pressed={assignId === m.id}
              aria-label={`Quick assign ${m.name}`}
              onClick={() => pickAssignee(m)}
            >
              {initials[m.id]}
            </button>
          ))}
          </div>
          <button className="btn pri" ref={sheetBtnRef} onClick={() => setSheet(true)}>
            Settle up
          </button>
        </div>
      </div>
      <div className="sync" id="sync" role="status">
        {status}
      </div>
    </div>
  );
}

// Subtotal or total off from the printed receipt: one headline, one fix. Only an amount the items are
// short by can be fixed with an item (prices can't be negative), so "over" offers the details only.
function MismatchCard({ warns, receipt, payer, format: f, send }) {
  const [details, setDetails] = useState(false);
  if (!warns.length) return null;
  const sub = warns.find((c) => c.code === "subtotal_mismatch");
  const mm = sub ?? warns.find((c) => c.code === "total_mismatch");
  const off = mm ? mm.actualCents - mm.expectedCents : 0;
  const canFix = off < 0 && (mm === sub || receipt?.subtotalCents == null);
  return (
    <div className="mismatch" id="banner" role="alert">
      <strong>{mm ? `${f(Math.abs(off))} ${off > 0 ? "over" : "under"} the printed receipt` : "Doesn't match the printed receipt"}</strong>
      <p>
        {mm
          ? `Items ${mm === sub ? "add to" : "plus tax come to"} ${f(mm.actualCents)}, receipt says ${f(mm.expectedCents)}. ${
              off > 0 ? "Likely a duplicated line or a missed coupon." : "Likely a missing line or a misread price."
            }`
          : warns[0].message}
      </p>
      <div className="mm-actions">
        {canFix && (
          <button
            className="btn"
            onClick={() =>
              send({
                op: "add_item",
                item: { name: ADJUSTMENT, priceCents: -off, taxable: false, ...(payer && { shares: { [payer.id]: 1 } }) },
              })
            }
          >
            Add +{f(-off)} adjustment
          </button>
        )}
        <button className="tool" aria-expanded={details} onClick={() => setDetails(!details)}>
          Details
        </button>
      </div>
      {details && (
        <ul>
          {warns.map((w) => (
            <li key={w.code}>{w.message}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
