"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { validate } from "@/lib/split";
import { SHARE_ID, newShareId } from "@/lib/ids";
import { demoState, migrateV1, readState, sanitize, writeState } from "@/lib/store";
import SplitView from "./SplitView";
import EditView from "./EditView";

const SHARED = "Shared — changes save for everyone with the link";
const api = (id) => `/api/receipts/${encodeURIComponent(id)}`;

// id: a split's share id, or undefined for the example (/demo).
export default function SplitApp({ id }) {
  const router = useRouter();
  const [S, setS] = useState(null);
  const [sync, setSync] = useState("");
  const [loads, setLoads] = useState(0); // bumps when state is replaced wholesale, to remount uncontrolled inputs
  const [blocked, setBlocked] = useState(0); // problems found when trying to leave edit mode
  const latest = useRef(null); // newest state, for async pushes and pagehide
  const pushTimer = useRef(0);
  const pushChain = useRef(Promise.resolve(true));

  function show(state) {
    latest.current = state;
    setS(state);
    setLoads((n) => n + 1);
  }

  // Local copy first (instant, works offline), then the server copy for shared splits.
  useEffect(() => {
    migrateV1();
    if (!id) {
      show(readState(null) ?? demoState());
      return;
    }
    if (!SHARE_ID.test(id)) {
      router.replace("/?m=bad");
      return;
    }
    const local = readState(id);
    if (local) {
      show(local);
      setSync(local.shared ? SHARED : "");
      if (!local.shared) return; // never shared: only this browser has it
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(api(id));
        if (res.status === 404) throw new Error("missing");
        if (!res.ok) throw new Error("server");
        const next = sanitize({ ...(await res.json()).data, share: id, shared: true, mode: local?.mode ?? "split" });
        if (!next) throw new Error("bad data");
        if (cancelled) return;
        show(next);
        writeState(next); // local only: re-uploading what we just fetched could clobber a newer edit
        setSync(SHARED);
      } catch (err) {
        if (cancelled) return;
        if (!local) {
          router.replace(`/?m=${err.message === "missing" ? "missing" : "offline"}`);
          return;
        }
        setSync(err.message === "missing" ? "This split isn't on the server any more — showing your copy" : "Offline — showing your copy; changes sync when you're back");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, router]);

  // ---------- sync ----------

  async function sendState(state) {
    try {
      const res = await fetch(api(state.share), { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(state) });
      if (!res.ok) throw new Error(res.status);
      setSync("Saved");
      return true;
    } catch {
      setSync("Not saved — check your connection");
      return false;
    }
  }
  // One PUT at a time, in order, so an older state can never land after a newer one.
  function push() {
    clearTimeout(pushTimer.current);
    pushTimer.current = 0;
    const state = latest.current;
    return (pushChain.current = pushChain.current.then(() => sendState(state)));
  }
  function schedulePush() {
    clearTimeout(pushTimer.current);
    setSync("Saving…");
    pushTimer.current = setTimeout(push, 500);
  }
  // Don't lose the last edit when the tab closes mid-debounce.
  useEffect(() => {
    const flush = () => {
      const s = latest.current;
      if (pushTimer.current && s?.shared)
        fetch(api(s.share), { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(s), keepalive: true });
    };
    addEventListener("pagehide", flush);
    return () => {
      removeEventListener("pagehide", flush);
      flush(); // client-side navigation away
      clearTimeout(pushTimer.current);
    };
  }, []);

  // Every edit: copy, mutate, save locally, sync if shared.
  function change(mutate) {
    const next = structuredClone(latest.current);
    mutate(next);
    latest.current = next;
    setS(next);
    writeState(next);
    if (next.shared) schedulePush();
  }

  // -> the link, or null if the server couldn't store it
  async function share() {
    const before = latest.current;
    latest.current = { ...structuredClone(before), share: before.share ?? newShareId(), shared: true }; // the example gets an id when first shared
    if (!(await push())) {
      // Keep any edits made while the request was in flight; only undo the sharing.
      latest.current = { ...latest.current, share: before.share, shared: before.shared };
      return null;
    }
    const next = latest.current;
    setS(next);
    writeState(next);
    if (id !== next.share) history.replaceState(null, "", `/r/${next.share}`);
    return `${location.origin}/r/${next.share}`;
  }

  function setMode(mode) {
    const problems = mode === "split" ? validate(latest.current.receipt).length : 0;
    setBlocked(problems);
    change((s) => {
      s.mode = problems ? "edit" : mode;
    });
  }

  useEffect(() => {
    if (S) document.title = `${S.receipt.title.trim() || "Receipt"} split · Splitly`;
  }, [S]);

  if (!S) return <p className="loading">Loading…</p>;

  const title = S.receipt.title.trim() || "Receipt";
  const n = S.receipt.people.length;
  return (
    <>
      <h1 id="title">{S.mode === "edit" ? `${title}: edit receipt` : `${title} run, split ${n} way${n === 1 ? "" : "s"}`}</h1>
      <p className="lede">
        {S.mode === "edit" ? (
          <>
            Type in the receipt as printed. Mark taxable items, add bottle deposits and coupons to the item they belong to, and add fees that
            aren&apos;t on the receipt (like a membership) as <b>extra</b>.
          </>
        ) : (
          <>
            Every item starts shared by everyone. Tap names to take people off an item, or use <b>Uneven</b> for things like 2 shares vs 1. Tax
            and bottle deposits stay with the item they belong to.
          </>
        )}
      </p>
      <nav className="modes" aria-label="View">
        <button className="mode" data-mode="split" aria-pressed={S.mode === "split"} onClick={() => setMode("split")}>
          Split
        </button>
        <button className="mode" data-mode="edit" aria-pressed={S.mode === "edit"} onClick={() => setMode("edit")}>
          Edit receipt
        </button>
      </nav>
      {S.mode === "split" ? (
        <SplitView S={S} change={change} share={share} sync={sync} />
      ) : (
        <EditView key={loads} S={S} change={change} blocked={blocked} onDone={() => setMode("split")} />
      )}
    </>
  );
}
