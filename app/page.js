import Link from "next/link";
import ConnectorCard from "@/components/ConnectorCard";
import YourSplits from "@/components/YourSplits";
import { MCP_URL, SAMPLE_PROMPT } from "@/lib/config";
import "./home.css";

const FACTS = ["No sign-up", "Tax, deposits and coupons", "Live for everyone with the link", "Exact to the cent"];
const STEPS = [
  ["Send the receipt.", "Your agent reads every line, including coupons and bottle deposits, and checks it against the printed totals."],
  ["Tap who had what.", "Open the link and tap names on each item. Everyone sees the same split, live."],
  ["Settle up.", "Copy a summary of who owes whom into the group chat."],
];
const Check = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
    <path d="m5 12 5 5 9-10" />
  </svg>
);

// Source order is reading order for agents and people alike: no CSS reordering on this page.
export default function Page() {
  return (
    <div className="home" id="home">
      <section className="hero">
        <div className="hero-copy">
          <h1>Split the shop, exact to the cent.</h1>
          <p className="lede">
            Send the receipt to your agent, or type it in. Tap who had what, and Splitly works out what everyone owes the person who paid.
          </p>
          <div className="btns">
            <Link className="btn pri" id="start" href="/new">
              Start a split
            </Link>
            <Link className="btn" href="/s/demo">
              See an example
            </Link>
          </div>
          <ul className="facts">
            {FACTS.map((f) => (
              <li key={f}>
                <Check />
                {f}
              </li>
            ))}
          </ul>
        </div>
        <ConnectorCard mcpUrl={MCP_URL} prompt={SAMPLE_PROMPT} />
      </section>
      <YourSplits />
      <section className="how" aria-labelledby="how-h">
        <h2 id="how-h">How it works</h2>
        <ol>
          {STEPS.map(([title, body]) => (
            <li key={title}>
              <b>{title}</b> {body}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
