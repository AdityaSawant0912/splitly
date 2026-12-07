import { cache } from "react";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { getSplit } from "@/lib/splits";
import { CreateSplit } from "@/lib/schema";
import { buildSplit } from "@/lib/patch";
import { computeSplit, formatMoney } from "@/lib/calc";
import fixture from "@/fixtures/costco-2026-12-06.json";
import SplitClient from "@/components/SplitClient";
import "./split.css";

// /s/demo: the Costco fixture, built fresh per request and never saved. Real ids are 16 characters, so "demo" can't collide.
function demoView() {
  const at = new Date().toISOString();
  const split = buildSplit(CreateSplit.parse(fixture));
  split.history = [{ at, version: 1, via: "web", changes: ["Example split: try tapping names. Nothing here is saved."] }];
  return { id: "demo", demo: true, url: "", version: 1, split: { ...split, createdVia: "web", version: 1, createdAt: at, updatedAt: at } };
}

// One read per request, shared by the metadata and the page. Dates become strings, as the API returns them.
const load = cache(async (id) => {
  if (id === "demo") return demoView();
  const db = await getDb();
  const res = db && (await getSplit(db, id));
  if (res?.status !== 200) return null;
  const { id: splitId, url, version, split } = res.body; // the client computes the rest
  return JSON.parse(JSON.stringify({ id: splitId, url, version, split }));
});

export async function generateMetadata({ params }) {
  const view = await load((await params).id);
  if (!view) return { title: "Split not found · Splitly", robots: { index: false } };
  const total = formatMoney(computeSplit(view.split).grandTotalCents, view.split.currency);
  return {
    title: `${view.demo ? "Example: " : ""}${view.split.title} · Splitly`,
    description: `${total} split between ${view.split.members.map((m) => m.name).join(", ")}.`,
    robots: { index: false, follow: false },
  };
}

export default async function SplitPage({ params }) {
  const view = await load((await params).id);
  if (!view) redirect("/?m=missing"); // home explains it
  return <SplitClient key={view.id} initial={view} />;
}
