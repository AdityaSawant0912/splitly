// Client-side state: shape, sanitizing and localStorage. Same storage format as the pre-Next app.
import { itemTotals, validate } from "./split.js";
import { SHARE_ID, newShareId, uid } from "./ids.js";
import demo from "./receipts/costco-1206.js";

export const MAX_SHARES = 9;
export const PALETTE = ["#e4572e", "#2f6fde", "#1a9a6b", "#c27c00", "#9b4dca", "#d13f7a", "#0f8b8d", "#6b7a1f"];

// state = { receipt, w: { itemId: { personId: shares } }, payer: personId, mode: "split" | "edit",
//           share: id (null only for the example), shared: synced to the server? }

export const blankItem = () => ({ id: uid(), name: "", price: NaN, taxable: false, deposit: 0, coupon: 0, extra: false });
export const demoState = () => ({ receipt: structuredClone(demo), w: {}, payer: demo.payer, mode: "split", share: null, shared: false });
export function blankState(share) {
  const me = { id: uid(), name: "", color: PALETTE[0] };
  return { receipt: { id: uid(), title: "", tax: 0, people: [me], items: [blankItem()] }, w: {}, payer: me.id, mode: "edit", share, shared: false };
}

// localStorage and the server are untrusted: rebuild everything from checked parts.
export function sanitize(s) {
  const r = s?.receipt;
  const str = (x) => typeof x === "string";
  const num = (x) => (typeof x === "number" ? x : NaN); // JSON turns NaN into null
  if (!r || !Array.isArray(r.people) || !Array.isArray(r.items)) return null;
  if (!r.people.every((p) => p && str(p.id) && str(p.name)) || !r.items.every((i) => i && str(i.id) && str(i.name))) return null;
  const ids = [...r.people, ...r.items].map((x) => x.id);
  if (new Set(ids).size !== ids.length) return null;
  const receipt = {
    id: str(r.id) ? r.id : uid(),
    title: str(r.title) ? r.title : "",
    tax: num(r.tax),
    people: r.people.map((p, k) => ({ id: p.id, name: p.name, color: /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : PALETTE[k % PALETTE.length] })),
    items: r.items.map((i) => ({
      id: i.id,
      name: i.name,
      price: num(i.price),
      deposit: num(i.deposit ?? 0),
      coupon: num(i.coupon ?? 0),
      taxable: !!i.taxable,
      extra: !!i.extra,
    })),
  };
  const w = {};
  for (const [itemId, row] of Object.entries(s.w && typeof s.w === "object" ? s.w : {}))
    for (const [pid, x] of Object.entries(row && typeof row === "object" ? row : {}))
      if (Number.isInteger(x) && x >= 0 && x <= MAX_SHARES) (w[itemId] ??= {})[pid] = x;
  const payer = receipt.people.some((p) => p.id === s.payer) ? s.payer : receipt.people[0]?.id;
  const mode = s.mode === "edit" || validate(receipt).length ? "edit" : "split";
  const share = str(s.share) && SHARE_ID.test(s.share) ? s.share : null;
  return { receipt, w, payer, mode, share, shared: !!(share && s.shared) };
}

// splitly:r:<id> one split · splitly:demo the example · splitly:recent the home list
const keyFor = (share) => (share ? "splitly:r:" + share : "splitly:demo");
const RECENT = "splitly:recent";

function readJSON(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}
function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export const readState = (share) => sanitize(readJSON(keyFor(share)));

export function readRecent() {
  const list = readJSON(RECENT);
  if (!Array.isArray(list)) return [];
  return list
    .filter((e) => e && typeof e.id === "string" && SHARE_ID.test(e.id) && typeof e.title === "string" && Number.isFinite(e.at))
    .map((e) => ({
      id: e.id,
      title: e.title,
      total: Number.isFinite(e.total) ? e.total : null,
      people: Number.isInteger(e.people) && e.people >= 0 ? e.people : 0,
      shared: e.shared === true,
      at: e.at,
    }));
}

// Keep the home list in step with a split's latest local save.
function remember(state) {
  if (!state.share) return; // the example isn't one of "your splits"
  const r = state.receipt;
  const entry = {
    id: state.share,
    title: r.title.trim(),
    total: validate(r).length ? null : itemTotals(r).grandTotal,
    people: r.people.length,
    shared: state.shared,
    at: Date.now(),
  };
  // ponytail: no cap. Evicting would delete splits that exist nowhere else; a split is a few KB.
  writeJSON(RECENT, [entry, ...readRecent().filter((e) => e.id !== entry.id)]);
}

export function writeState(state) {
  writeJSON(keyFor(state.share), state);
  remember(state);
}

export function forget(id) {
  localStorage.removeItem(keyFor(id));
  writeJSON(
    RECENT,
    readRecent().filter((e) => e.id !== id),
  );
}

// Before PRD 006 a browser held one receipt under splitly:v1. Move it into the list.
export function migrateV1() {
  const old = sanitize(readJSON("splitly:v1"));
  if (old) {
    const share = old.share ?? newShareId();
    if (!readState(share)) writeState({ ...old, share, shared: !!old.share });
  }
  localStorage.removeItem("splitly:v1");
  localStorage.removeItem("splitly:costco-1206"); // PRD 002/003 builds
}
