"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { money as f } from "@/lib/split";
import { SHARE_ID, newShareId } from "@/lib/ids";
import { blankState, forget, migrateV1, readRecent, writeState } from "@/lib/store";
import useTwoTap from "./useTwoTap";

const MESSAGES = {
  missing: "Couldn't find that split. It may not have been shared.",
  offline: "Couldn't open that split — check your connection.",
  bad: "That link doesn't look right.",
};
const dateFmt = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

export default function Home({ appUrl }) {
  const host = appUrl.replace(/^https?:\/\//, "");
  const router = useRouter();
  const [list, setList] = useState(null); // null until localStorage is read (client only)
  const [message, setMessage] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    // Links shared before the Next.js move: /?r=<id> and /?demo
    const legacy = params.get("r");
    if (legacy || params.has("demo")) {
      router.replace(!legacy ? "/demo" : SHARE_ID.test(legacy) ? `/r/${legacy}` : "/?m=bad");
      return;
    }
    migrateV1();
    setList(readRecent());
    const m = params.get("m");
    if (m) {
      setMessage(MESSAGES[m] ?? "");
      history.replaceState(null, "", "/");
    }
  }, [router]);

  function start() {
    const state = blankState(newShareId());
    writeState(state);
    router.push(`/r/${state.share}`);
  }

  function remove(id) {
    forget(id);
    setList(readRecent());
  }

  return (
    <section className="home">
      <h1>Split the shop, exact to the cent.</h1>
      <p className="lede">
        Type in a shared receipt, tap who had what, and Splitly works out what everyone owes the person who paid — tax, bottle deposits and
        coupons included. Share one link and the whole house sees the same split.
      </p>
      <div className="btns">
        <button className="btn pri" id="start" onClick={start}>
          Start a split
        </button>
        <Link className="btn" href="/demo">
          See an example
        </Link>
      </div>
      <p className="msg" id="home-msg" role="status">
        {message}
      </p>
      <section className="agents" aria-labelledby="agents-h">
        <h2 className="hh" id="agents-h">Use it from your AI agent</h2>
        <p>
          Agents: read <a href="/llms.txt">{`${host}/llms.txt`}</a>. It has everything needed to create a split from a receipt in one call.
        </p>
        <p>
          MCP server: <code className="mono">{`${appUrl}/api/mcp`}</code>. In Claude, open Settings → Connectors → Add custom connector and paste it, then
          send a receipt photo and everyone&apos;s names.
        </p>
        <p>
          REST API: <code className="mono">{`${appUrl}/api/splits`}</code>, described at <a href="/openapi.json">{`${host}/openapi.json`}</a>.
        </p>
      </section>
      <h2 className="hh">Your splits</h2>
      <ul className="recent" id="recent">
        {list?.map((e) => (
          <RecentItem key={e.id} entry={e} onRemove={() => remove(e.id)} />
        ))}
      </ul>
      {list && !list.length && (
        <p className="note" id="recent-empty">
          Splits you start or open on this device show up here.
        </p>
      )}
    </section>
  );
}

// Remove needs two taps: an unshared split exists nowhere else.
function RecentItem({ entry: e, onRemove }) {
  const [armed, tap] = useTwoTap(onRemove);
  const title = e.title || "Untitled split";
  const meta = [`${e.people} ${e.people === 1 ? "person" : "people"}`, e.shared ? "Shared" : "This device only", dateFmt.format(e.at)].join(" · ");
  return (
    <li>
      <Link href={`/r/${e.id}`}>
        <span className="nm">{title}</span>
        <span className="mono">{e.total == null ? "—" : f(e.total)}</span>
        <span className="meta">{meta}</span>
      </Link>
      <button className="tool danger" data-forget={e.id} onClick={tap} aria-label={`Remove ${title} from this device`}>
        {armed ? "Tap again" : "Remove"}
      </button>
    </li>
  );
}
