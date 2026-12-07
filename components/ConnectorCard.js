"use client";

import { useEffect, useRef, useState } from "react";

// Copies text; if the clipboard is blocked (http, permissions), selects the element so one more copy gets it.
function useCopy(text, ref) {
  const [copied, setCopied] = useState(false);
  const timer = useRef();
  useEffect(() => () => clearTimeout(timer.current), []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1600);
    } catch {
      const el = ref.current;
      if (el.select) return el.select();
      const range = document.createRange();
      range.selectNodeContents(el);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    }
  }
  return { copy, copied };
}

export default function ConnectorCard({ mcpUrl, prompt }) {
  const input = useRef();
  const promptEl = useRef();
  const mcp = useCopy(mcpUrl, input);
  const pr = useCopy(prompt, promptEl);
  return (
    <section className="connector" id="agents" aria-labelledby="agents-h">
      <h2 id="agents-h">Let your agent split it</h2>
      <p className="help">Add Splitly as a connector once. After that, send a receipt photo and everyone&apos;s names.</p>
      <label htmlFor="mcp-url">MCP server URL</label>
      <div className="field">
        <input id="mcp-url" ref={input} className="mono" readOnly value={mcpUrl} onFocus={(e) => e.target.select()} />
        <button className="btn pri" id="copy-mcp" onClick={mcp.copy} aria-live="polite">
          {mcp.copied ? "Copied" : "Copy"}
        </button>
      </div>
      <ol className="steps">
        <li>In Claude, open Settings → Connectors → Add custom connector.</li>
        <li>Paste the URL and save.</li>
        <li>Send a receipt photo, everyone&apos;s names and who paid.</li>
      </ol>
      <div className="prompt-hd">
        <span>Try this prompt</span>
        <button className="tool" onClick={pr.copy} aria-live="polite">
          {pr.copied ? "Copied" : "Copy prompt"}
        </button>
      </div>
      <p className="prompt mono" ref={promptEl}>
        {prompt}
      </p>
      <p className="fallback">
        No MCP? Use the <a href="/openapi.json">REST API</a>, or point any agent at <a href="/llms.txt">llms.txt</a>.
      </p>
    </section>
  );
}
