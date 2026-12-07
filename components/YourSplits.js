"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { formatMoney } from "@/lib/calc";
import { dropLegacy, eachLimit, forget, readRecent, restore } from "@/lib/recent";

const MESSAGES = {
  missing: "Couldn't find that split. It may have expired after 180 days without changes.",
};
const day = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const time = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const edited = (d) => `edited ${d.toDateString() === new Date().toDateString() ? time.format(d) : day.format(d)}`;

// Splits saved on this device. Client-only and after the hero, so it never delays what agents read.
export default function YourSplits() {
  const [list, setList] = useState(null); // null until localStorage is read
  const [info, setInfo] = useState({}); // id -> details from the API
  const [message, setMessage] = useState("");
  const [undo, setUndo] = useState(null); // the entry just removed
  const [all, setAll] = useState(false);
  const undoTimer = useRef();

  useEffect(() => {
    dropLegacy();
    const saved = readRecent();
    setList(saved);
    const m = new URLSearchParams(location.search).get("m");
    if (m) {
      setMessage(MESSAGES[m] ?? "");
      history.replaceState(null, "", "/");
    }
    // ponytail: the full GET per split; add a summary endpoint if lists get long (max 50 saved).
    eachLimit(saved, 6, async ({ id }) => {
      try {
        const res = await fetch(`/api/splits/${id}`);
        if (res.status === 404) {
          forget(id); // shown as Expired now, gone next visit
          return setInfo((x) => ({ ...x, [id]: { expired: true } }));
        }
        if (!res.ok) return;
        const { split, computed } = await res.json();
        setInfo((x) => ({ ...x, [id]: { split, total: formatMoney(computed.grandTotalCents, split.currency) } }));
      } catch {} // offline: the row keeps its local title
    });
    return () => clearTimeout(undoTimer.current);
  }, []);

  function remove(e) {
    forget(e.id);
    setList(readRecent());
    setUndo(e);
    clearTimeout(undoTimer.current);
    undoTimer.current = setTimeout(() => setUndo(null), 5000);
  }
  function undoRemove() {
    restore(undo);
    setList(readRecent());
    setUndo(null);
  }

  const edit = (e) => Date.parse(info[e.id]?.split?.updatedAt) || e.at;
  const rows = [...(list ?? [])].sort((a, b) => edit(b) - edit(a));

  return (
    <>
      {message && (
        <p className="msg home-msg" role="status">
          {message}
        </p>
      )}
      {rows.length > 0 && (
        <section className={`your-splits${all ? " all" : ""}`} id="splits" aria-labelledby="ys-h">
          <div className="ys-hd">
            <h2 id="ys-h">Your splits</h2>
            <span>Saved on this device</span>
          </div>
          <ul>
            {rows.map((e) => {
              const d = info[e.id];
              const s = d?.split;
              const people = s?.members.length ?? e.people;
              const date = s?.date && day.format(new Date(`${s.date}T00:00`));
              const meta = [s?.store, date, `${people} ${people === 1 ? "person" : "people"}`, edited(new Date(edit(e)))].filter(Boolean).join(" · ");
              return (
                <li key={e.id} className="ys-row">
                  <div className="ys-main">
                    <Link href={`/s/${e.id}`}>{s?.title || e.title || "Untitled split"}</Link>
                    <div className="ys-meta">{meta}</div>
                  </div>
                  {s && (
                    <div className="dots" aria-hidden="true">
                      {s.members.slice(0, 4).map((m) => (
                        <i key={m.id} style={{ "--c": m.color }} />
                      ))}
                    </div>
                  )}
                  <div className="ys-amt">
                    {d?.expired ? (
                      <span className="st">Expired</span>
                    ) : d ? (
                      <>
                        <b className="mono">{d.total}</b>
                        <span className={`st${s.finishedAt ? " fin" : ""}`}>{s.finishedAt ? "Finished" : "Open"}</span>
                      </>
                    ) : (
                      <span className="skel" aria-label="Loading" />
                    )}
                  </div>
                  <details className="ys-more">
                    <summary aria-label={`More actions for ${s?.title || e.title || "this split"}`}>⋯</summary>
                    <div className="menu">
                      <button
                        onClick={(ev) => {
                          navigator.clipboard?.writeText(`${location.origin}/s/${e.id}`).catch(() => {});
                          ev.currentTarget.closest("details").open = false;
                        }}
                      >
                        Copy link
                      </button>
                      {/* Only drops it from this list; the split stays at its link. */}
                      <button onClick={() => remove(e)}>Remove from this list</button>
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
          {rows.length > 2 && !all && (
            <button className="btn show-all" onClick={() => setAll(true)}>
              Show all {rows.length}
            </button>
          )}
        </section>
      )}
      {undo && (
        <div className="toast" role="status">
          Removed {undo.title || "split"} from this list.
          <button className="tool" onClick={undoRemove}>
            Undo
          </button>
        </div>
      )}
    </>
  );
}
