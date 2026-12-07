"use client";

// Sidebar people list. Amounts count to their new value at once; the order waits until 500 ms after the
// last change so fast taps don't shuffle the list, then rows slide into place. Each changed person gets a
// chip with the change since the burst began, gone 2.5 s after the last change. Local taps and polled
// updates from other people both arrive here as new totals, so they animate the same way.
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion, useSpring, useTransform } from "motion/react";
import { sortPeople } from "@/lib/people";

const SORT_MS = 500;
const CHIP_MS = 2500;

function usePeopleOrder(members, owed, items) {
  const key = JSON.stringify(members.map((m) => [m.id, owed[m.id], items[m.id]]));
  const prev = useRef(owed); // totals at the last change
  const base = useRef(null); // totals when the current burst began
  const timers = useRef({});
  const [order, setOrder] = useState(() => sortPeople([], members, owed, items));
  const [deltas, setDeltas] = useState({});

  useEffect(() => {
    if (prev.current === owed) return; // first render
    base.current ??= prev.current;
    prev.current = owed;
    const from = base.current;
    setDeltas(Object.fromEntries(members.filter((m) => owed[m.id] !== (from[m.id] ?? 0)).map((m) => [m.id, owed[m.id] - (from[m.id] ?? 0)])));
    clearTimeout(timers.current.sort);
    clearTimeout(timers.current.chip);
    timers.current.sort = setTimeout(() => setOrder((o) => sortPeople(o, members, owed, items)), SORT_MS);
    timers.current.chip = setTimeout(() => {
      base.current = null;
      setDeltas({});
    }, CHIP_MS);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => (clearTimeout(timers.current.sort), clearTimeout(timers.current.chip)), []);

  // Until the re-sort lands, a person just added goes last and a removed one drops out.
  const ids = new Set(members.map((m) => m.id));
  return { order: [...order.filter((id) => ids.has(id)), ...members.map((m) => m.id).filter((id) => !order.includes(id))], deltas };
}

function AnimatedAmount({ cents, format }) {
  const reduce = useReducedMotion();
  const spring = useSpring(cents, { stiffness: 120, damping: 20 });
  const text = useTransform(spring, (v) => format(Math.round(v)));
  useEffect(() => {
    if (reduce) spring.jump(cents);
    else spring.set(cents);
  }, [cents, reduce, spring]);
  return <motion.span className="amt mono">{text}</motion.span>;
}

function DeltaChip({ cents, format }) {
  const reduce = useReducedMotion();
  return (
    <AnimatePresence>
      {cents ? (
        <motion.span
          key="chip"
          className={`delta mono ${cents > 0 ? "up" : "down"}`}
          initial={reduce ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduce ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0 }}
        >
          {cents > 0 ? "+" : "−"}
          {format(Math.abs(cents))}
        </motion.span>
      ) : null}
    </AnimatePresence>
  );
}

export default function PeopleList({ members, computed, paidBy, format }) {
  const reduce = useReducedMotion();
  const owed = Object.fromEntries(members.map((m, k) => [m.id, computed.members[k].owedCents]));
  const items = Object.fromEntries(members.map((m, k) => [m.id, computed.members[k].itemCount]));
  const { order, deltas } = usePeopleOrder(members, owed, items);
  const byId = Object.fromEntries(members.map((m) => [m.id, m]));
  const total = computed.grandTotalCents;
  return (
    <LayoutGroup>
      <ul className="people" id="people">
        {order.map((id) => {
          const m = byId[id];
          const n = items[id];
          const pct = total && owed[id] ? Math.max(1.5, (owed[id] / total) * 100) : 0;
          return (
            <motion.li
              key={id}
              layout={!reduce}
              transition={{ type: "spring", stiffness: 500, damping: 40 }}
              className={`person${n ? "" : " idle"}${deltas[id] ? " changed" : ""}`}
              style={{ "--c": m.color }}
            >
              <div className="who">
                <i />
                <span className="nm">{m.name}</span>
                {id === paidBy && <span className="paid">paid</span>}
                <DeltaChip cents={deltas[id]} format={format} />
                <AnimatedAmount cents={owed[id]} format={format} />
              </div>
              <div className="meta">
                <div className="bar">
                  <b style={{ width: `${pct}%` }} />
                </div>
                <span>
                  {n} item{n === 1 ? "" : "s"}
                </span>
              </div>
            </motion.li>
          );
        })}
      </ul>
    </LayoutGroup>
  );
}

// Phones: the same totals as one sideways-scrolling row, stuck under the header.
export function TotalsStrip({ members, computed, format }) {
  const reduce = useReducedMotion();
  const owed = Object.fromEntries(members.map((m, k) => [m.id, computed.members[k].owedCents]));
  const items = Object.fromEntries(members.map((m, k) => [m.id, computed.members[k].itemCount]));
  const { order, deltas } = usePeopleOrder(members, owed, items);
  const byId = Object.fromEntries(members.map((m) => [m.id, m]));
  return (
    <LayoutGroup>
      <ul className="strip" aria-label="Totals">
        {order.map((id) => (
          <motion.li
            key={id}
            layout={!reduce}
            transition={{ type: "spring", stiffness: 500, damping: 40 }}
            className={`${items[id] ? "" : "idle"}${deltas[id] ? " changed" : ""}`}
            style={{ "--c": byId[id].color }}
          >
            <i />
            <span className="nm">{byId[id].name}</span>
            <AnimatedAmount cents={owed[id]} format={format} />
          </motion.li>
        ))}
      </ul>
    </LayoutGroup>
  );
}
