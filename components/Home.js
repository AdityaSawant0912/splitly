"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { dropLegacy, forget, readRecent } from "@/lib/recent";

const MESSAGES = {
  missing: "Couldn't find that split. It may have expired after 180 days without changes.",
};
const dateFmt = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

export default function Home({ appUrl }) {
  const host = appUrl.replace(/^https?:\/\//, "");
  const [list, setList] = useState(null); // null until localStorage is read (client only)
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState("");

  async function copyMcp(url) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied("Copied — paste it into your agent's connector settings.");
    } catch {
      // Clipboard blocked (http, old browser, permissions): select the URL so one more copy gets it.
      const range = document.createRange();
      range.selectNodeContents(document.getElementById("mcp-url"));
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      setCopied("Copy was blocked here; the URL is selected, so copy it from there.");
    }
  }

  useEffect(() => {
    dropLegacy();
    setList(readRecent());
    const m = new URLSearchParams(location.search).get("m");
    if (m) {
      setMessage(MESSAGES[m] ?? "");
      history.replaceState(null, "", "/");
    }
  }, []);

  return (
    <section className="home">
      <h1>Split the shop, exact to the cent.</h1>
      <p className="lede">
        Snap the receipt and let your agent split it, or type it in. Tap who had what, and Splitly works out what everyone owes the person who paid — tax,
        bottle deposits and coupons included. Everyone with the link sees the same split, live.
      </p>
      <div className="btns">
        <Link className="btn pri" id="start" href="/new">
          Start a split
        </Link>
        <Link className="btn" href="/s/demo">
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
          MCP server: <code className="mono" id="mcp-url">{`${appUrl}/api/mcp`}</code>. In Claude, open Settings → Connectors → Add custom connector and paste
          it, then send a receipt photo and everyone&apos;s names.
        </p>
        <p className="copyrow">
          <button className="btn" id="copy-mcp" onClick={() => copyMcp(`${appUrl}/api/mcp`)}>
            Copy MCP URL
          </button>
          <span role="status">{copied}</span>
        </p>
        <p>
          REST API: <code className="mono">{`${appUrl}/api/splits`}</code>, described at <a href="/openapi.json">{`${host}/openapi.json`}</a>.
        </p>
      </section>
      <h2 className="hh">Your splits</h2>
      <ul className="recent" id="recent">
        {list?.map((e) => (
          <li key={e.id}>
            <Link href={`/s/${e.id}`}>
              <span className="nm">{e.title || "Untitled split"}</span>
              <span className="meta">{[`${e.people} ${e.people === 1 ? "person" : "people"}`, dateFmt.format(e.at)].join(" · ")}</span>
            </Link>
            {/* Only drops it from this list; the split stays at its link. */}
            <button className="tool" onClick={() => setList((forget(e.id), readRecent()))} aria-label={`Remove ${e.title} from this list`}>
              Remove
            </button>
          </li>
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
