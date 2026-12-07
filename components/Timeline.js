"use client";

// The edit timeline: the 5 newest rows, the rest one click away. A burst of quick edits from one
// source is one row that opens to show each change. Entries after the latest "Marked finished" are flagged.
import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { FINISHED, groupHistory } from "@/lib/history";

const VIA = { web: "on this page", mcp: "by an agent (MCP)", api: "through the API" };
const SHOW = 5;

// Stored in UTC, shown in the viewer's local time. The server doesn't know the viewer's zone, so the
// first render says UTC and the browser swaps in local time after hydration.
export function When({ at, timeOnly }) {
  const iso = new Date(at).toISOString();
  const utc = timeOnly ? `${iso.slice(11, 16)} UTC` : `${iso.replace("T", " ").slice(0, 16)} UTC`;
  const [local, setLocal] = useState(null);
  useEffect(() => setLocal(new Date(iso).toLocaleString(undefined, timeOnly ? { timeStyle: "short" } : { dateStyle: "medium", timeStyle: "short" })), [iso, timeOnly]);
  return (
    <time dateTime={iso} title={`${iso.replace("T", " ").slice(0, 16)} UTC`}>
      {local ?? utc}
    </time>
  );
}

function Entry({ e, timeOnly }) {
  return (
    <>
      <div className="when">
        <When at={e.at} timeOnly={timeOnly} /> · {timeOnly ? "" : `${VIA[e.via] ?? e.via} · `}v{e.version}
        {e.after && <span className="tag">after finish</span>}
      </div>
      <ul>
        {e.changes.map((c, j) => (
          <li key={j}>{c}</li>
        ))}
      </ul>
    </>
  );
}

function Row({ g, latest }) {
  const after = g.some((e) => e.after);
  const cls = [latest && "latest", after ? "after" : g.some((e) => e.finish) && "fin"].filter(Boolean).join(" ") || undefined;
  if (g.length === 1)
    return (
      <li className={cls}>
        <Entry e={g[0]} />
      </li>
    );
  const [newest, oldest] = [g[0], g.at(-1)];
  return (
    <li className={cls}>
      <details className="burst">
        <summary>
          <span className="when">
            {g.length} edits {VIA[newest.via] ?? newest.via} · <When at={oldest.at} timeOnly />
            {oldest.at.slice(0, 16) !== newest.at.slice(0, 16) && (
              <>
                –<When at={newest.at} timeOnly />
              </>
            )}{" "}
            · v{oldest.version}–v{newest.version}
            {after && <span className="tag">after finish</span>}
          </span>
        </summary>
        <ol>
          {g.map((e) => (
            <li key={e.k}>
              <Entry e={e} timeOnly />
            </li>
          ))}
        </ol>
      </details>
    </li>
  );
}

export default function Timeline({ history }) {
  const [all, setAll] = useState(false);
  const reduce = useReducedMotion();
  if (!history.length) return null;
  const lastFinish = history.findLastIndex((e) => e.changes.includes(FINISHED));
  // k: position in the history, a unique key (a write that edits and finishes makes two entries with one version).
  const groups = groupHistory(history.map((e, k) => ({ ...e, k, after: lastFinish >= 0 && k > lastFinish, finish: e.changes.includes(FINISHED) })));
  const older = groups.length - SHOW;
  return (
    <section className="timeline" aria-labelledby="thead">
      <h2 id="thead">
        <span>Timeline</span>
        <span className="count">
          {history.length} change{history.length === 1 ? "" : "s"}
        </span>
      </h2>
      <ol id="timeline">
        {groups.slice(0, SHOW).map((g, k) => (
          <Row key={g[0].k} g={g} latest={k === 0} />
        ))}
      </ol>
      <AnimatePresence initial={false}>
        {all && (
          <motion.ol
            key="older"
            className="older"
            initial={reduce ? false : { height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={reduce ? { opacity: 0, transition: { duration: 0 } } : { height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            {groups.slice(SHOW).map((g) => (
              <Row key={g[0].k} g={g} />
            ))}
          </motion.ol>
        )}
      </AnimatePresence>
      {older > 0 && (
        <button className="tool" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? "Show less" : `Show ${older} older change${older === 1 ? "" : "s"}`}
        </button>
      )}
    </section>
  );
}
