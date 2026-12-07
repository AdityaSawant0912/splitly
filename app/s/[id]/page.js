import { cache } from "react";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { getSplit } from "@/lib/splits";
import { computeSplit, formatMoney } from "@/lib/calc";
import SplitClient from "@/components/SplitClient";

// One read per request, shared by the metadata and the page. Dates become strings, as the API returns them.
const load = cache(async (id) => {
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
    title: `${view.split.title} · Splitly`,
    description: `${total} split between ${view.split.members.map((m) => m.name).join(", ")}.`,
    robots: { index: false, follow: false },
  };
}

export default async function SplitPage({ params }) {
  const view = await load((await params).id);
  if (!view) redirect("/?m=missing"); // home explains it

  return <SplitClient key={view.id} initial={view} />;
}
