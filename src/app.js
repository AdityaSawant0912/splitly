import { itemTotals, itemWeights, split, summary, validate, money as f } from "./split.js";
import demo from "./receipts/costco-1206.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
// ponytail: not crypto.randomUUID — that's missing on plain-http LAN hosts. Collisions irrelevant at receipt scale.
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

const MAX_SHARES = 9;
const PALETTE = ["#e4572e", "#2f6fde", "#1a9a6b", "#c27c00", "#9b4dca", "#d13f7a", "#0f8b8d", "#6b7a1f"];

// ---------- state ----------
// S = { receipt, w: { itemId: { personId: shares } }, payer: personId, mode: "split" | "edit",
//       share: id (null only for the example), shared: synced to the server? }
// null while the home page is showing.

const demoState = () => ({ receipt: structuredClone(demo), w: {}, payer: demo.payer, mode: "split", share: null, shared: false });
const blankState = (share) => {
  const me = { id: uid(), name: "", color: PALETTE[0] };
  return {
    receipt: { id: uid(), title: "", tax: 0, people: [me], items: [blankItem()] },
    w: {},
    payer: me.id,
    mode: "edit",
    share,
    shared: false,
  };
};
const blankItem = () => ({ id: uid(), name: "", price: NaN, taxable: false, deposit: 0, coupon: 0, extra: false });

// localStorage is untrusted: rebuild everything from checked parts.
function sanitize(s) {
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
    people: r.people.map((p, k) => ({
      id: p.id,
      name: p.name,
      color: /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : PALETTE[k % PALETTE.length],
    })),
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
  const share = typeof s.share === "string" && SHARE_ID.test(s.share) ? s.share : null;
  return { receipt, w, payer, mode, share, shared: !!(share && s.shared) };
}

// ---------- local storage ----------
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
const readState = (share) => sanitize(readJSON(keyFor(share)));

function readRecent() {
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

function forget(id) {
  localStorage.removeItem(keyFor(id));
  writeJSON(
    RECENT,
    readRecent().filter((e) => e.id !== id),
  );
}

const writeState = (state) => {
  writeJSON(keyFor(state.share), state);
  remember(state);
};
const saveLocal = () => writeState(S);
const save = () => {
  saveLocal();
  if (S.shared) schedulePush();
};

// Before PRD 006 a browser held one receipt under splitly:v1. Move it into the list.
function migrateV1() {
  const old = sanitize(readJSON("splitly:v1"));
  if (old) {
    const share = old.share ?? newShareId();
    if (!readState(share)) writeState({ ...old, share, shared: !!old.share });
  }
  localStorage.removeItem("splitly:v1");
  localStorage.removeItem("splitly:costco-1206"); // PRD 002/003 builds
}

// ---------- sharing (PRD 005) ----------
// The share id is the only key to a shared receipt, so it must be unguessable: 128 random bits.
const SHARE_ID = /^[A-Za-z0-9_-]{22,64}$/;
const newShareId = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const api = (id) => `api/receipts/${encodeURIComponent(id)}`;
const setSync = (t) => ($("sync").textContent = t);
let pushTimer = 0;
let pushChain = Promise.resolve(true);

// One PUT at a time, in order, so an older state can never land after a newer one.
function push() {
  clearTimeout(pushTimer);
  pushTimer = 0;
  return (pushChain = pushChain.then(sendState));
}
async function sendState() {
  try {
    const res = await fetch(api(S.share), { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(S) });
    if (!res.ok) throw new Error(res.status);
    setSync("Saved");
    return true;
  } catch {
    setSync("Not saved — check your connection");
    return false;
  }
}
function schedulePush() {
  clearTimeout(pushTimer);
  setSync("Saving…");
  pushTimer = setTimeout(push, 500);
}
// Don't lose the last edit when the tab closes mid-debounce.
addEventListener("pagehide", () => {
  if (pushTimer) fetch(api(S.share), { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(S), keepalive: true });
});

// Local copy first (instant, works offline), then the server copy for shared splits.
async function openSplit(id) {
  const local = readState(id);
  if (local) showSplit(local);
  if (local && !local.shared) return; // never shared: only this browser has it
  try {
    const res = await fetch(api(id));
    if (res.status === 404) throw new Error("missing");
    if (!res.ok) throw new Error("server");
    const next = sanitize({ ...(await res.json()).data, share: id, shared: true, mode: local?.mode ?? "split" });
    if (!next) throw new Error("bad data");
    showSplit(next);
    saveLocal(); // not save(): re-uploading what we just fetched could clobber a newer edit
    setSync("Shared — changes save for everyone with the link");
  } catch (err) {
    if (!local)
      return showHome(
        err.message === "missing" ? "Couldn't find that split. It may not have been shared." : "Couldn't open that split — check your connection.",
      );
    setSync(
      err.message === "missing"
        ? "This split isn't on the server any more — showing your copy"
        : "Offline — showing your copy; changes sync when you're back",
    );
  }
}

let S = null;
const open = new Set(); // items with the Uneven panel open
const R = () => S.receipt;
const payerIndex = () => Math.max(0, R().people.findIndex((p) => p.id === S.payer));

// ---------- split view ----------

function renderHead() {
  const r = R();
  const n = r.people.length;
  const title = r.title.trim() || "Receipt";
  document.title = `${title} split · Splitly`;
  $("title").textContent = S.mode === "edit" ? `${title}: edit receipt` : `${title} run, split ${n} way${n === 1 ? "" : "s"}`;
  $("lede").innerHTML =
    S.mode === "edit"
      ? `Type in the receipt as printed. Mark taxable items, add bottle deposits and coupons to the item they belong to, and add fees that aren't on the receipt (like a membership) as <b>extra</b>.`
      : `Every item starts shared by everyone. Tap names to take people off an item, or use <b>Uneven</b> for things like 2 shares vs 1. Tax and bottle deposits stay with the item they belong to.`;
  for (const b of document.querySelectorAll(".mode")) b.setAttribute("aria-pressed", b.dataset.mode === S.mode);
  $("split-view").hidden = S.mode !== "split";
  $("edit-view").hidden = S.mode !== "edit";
}

function footHTML(T) {
  const line = (a, b, cls = "") => `<div${cls ? ` class="${cls}"` : ""}><span>${esc(a)}</span><span>${f(b)}</span></div>`;
  return (
    line("Subtotal", T.subtotal) +
    line("Tax", T.tax) +
    line("Receipt total", T.receiptTotal) +
    T.extras.map((e) => line(e.name, e.total)).join("") +
    line("Grand total", T.grandTotal, "g")
  );
}

function renderReceipt(T) {
  const onReceipt = T.items.length - T.extras.length;
  $("rhead").innerHTML = `<span>${onReceipt} receipt item${onReceipt === 1 ? "" : "s"}${T.extras.map((e) => " + " + esc(e.name)).join("")}</span><span class="mono">${f(T.grandTotal)}</span>`;
  $("foot").innerHTML = footHTML(T);
  const rate = T.taxBase ? ((T.tax / T.taxBase) * 100).toFixed(2) + "%" : "0%";
  $("note").textContent = `Tax works out to ${rate} on taxable items, charged on full price before coupons, and stays with each taxable item. Per-person amounts are rounded so they always add up to the exact total. ${
    S.shared ? "Saved online: anyone with the link can see and edit it." : "Saved in this browser only until you share it."
  }`;
}

function renderItems(T) {
  const people = R().people;
  const n = people.length;
  $("items").innerHTML = T.items
    .map((i) => {
      const w = itemWeights(R(), S.w, i.id);
      const total = sum(w);
      const bits = [f(i.price)];
      if (i.coupon) bits.push("−" + f(i.coupon) + " coupon");
      if (i.deposit) bits.push("+" + f(i.deposit) + " deposit");
      if (i.tax) bits.push("+" + f(i.tax) + " tax");
      const each = !total
        ? "Nobody assigned"
        : w.some((x) => x > 1)
          ? "Uneven split"
          : f(i.total / total) + " each · " + (total === n ? `all ${n}` : `${total} ${total === 1 ? "person" : "people"}`);
      const isOpen = open.has(i.id);
      return `<li class="row${total ? "" : " none"}" data-id="${esc(i.id)}">
  <div class="top"><span class="nm">${esc(i.name)}</span><span class="tot mono">${f(i.total)}</span></div>
  <div class="sub"><span class="mono">${bits.join(" ")}</span><span class="each">${each}</span></div>
  <div class="chips">${people
    .map(
      (p, k) =>
        `<button class="chip" style="--c:${p.color}" data-k="${k}" aria-pressed="${w[k] > 0}">${esc(p.name)}${w[k] > 1 ? `<sup>×${w[k]}</sup>` : ""}</button>`,
    )
    .join("")}<button class="tool" data-a="all">All</button><button class="tool" data-a="unev" aria-expanded="${isOpen}">Uneven</button></div>
  <div class="unev"${isOpen ? "" : " hidden"}>${people
    .map(
      (p, k) =>
        `<div class="st" style="--c:${p.color}"><span><i></i>${esc(p.name)}</span><div><button data-s="-1" data-k="${k}" aria-label="One less share for ${esc(p.name)}">−</button><b class="mono">${w[k]}</b><button data-s="1" data-k="${k}" aria-label="One more share for ${esc(p.name)}">+</button></div></div>`,
    )
    .join("")}</div>
</li>`;
    })
    .join("");
}

function renderTotals() {
  const people = R().people;
  const T = itemTotals(R());
  const r = split(R(), S.w);
  const amt = r.cents.map((c) => c / 100);
  const max = Math.max(...amt, 1);
  $("people").innerHTML = people
    .map(
      (p, k) =>
        `<div class="card" style="--c:${p.color}"><div class="who"><i></i><span>${esc(p.name)}</span></div><div class="amt mono">${f(amt[k])}</div><div class="n">${r.counts[k]} item${r.counts[k] === 1 ? "" : "s"}</div><div class="bar"><b style="width:${(amt[k] / max) * 100}%"></b></div></div>`,
    )
    .join("");
  const assigned = sum(r.cents) / 100;
  $("check").innerHTML =
    r.unassigned > 0
      ? `<span class="bad">${f(r.unassigned)} not assigned to anyone</span><span>Assigned: ${f(assigned)} of ${f(T.grandTotal)}</span>`
      : `<span class="ok">Adds up to ${f(assigned)}</span><span>${T.extras.length ? "receipt + extras" : "receipt total"}</span>`;
  const pk = payerIndex();
  const paid = esc(people[pk].name);
  $("owes").innerHTML =
    people
      .map((p, k) => (k === pk || !r.cents[k] ? "" : `<li><span>${esc(p.name)} owes ${paid}</span><span class="mono">${f(amt[k])}</span></li>`))
      .join("") || `<li><span>Nobody owes ${paid} anything</span><span></span></li>`;
}

// innerHTML re-render drops focus; put it back on the same control so keyboard users don't lose their place.
function focusKey(el) {
  const row = el?.closest?.(".row");
  if (!row || el.tagName !== "BUTTON") return null;
  const attrs = ["a", "s", "k"].filter((d) => el.dataset[d] != null).map((d) => `[data-${d}="${CSS.escape(el.dataset[d])}"]`);
  return `.row[data-id="${CSS.escape(row.dataset.id)}"] button${attrs.join("")}`;
}

// Any change makes a shown summary stale.
function clearMsg() {
  $("msg").textContent = "";
  $("fallback").hidden = true;
}

function renderSplit() {
  const key = focusKey(document.activeElement);
  const T = itemTotals(R());
  clearMsg();
  renderReceipt(T);
  renderItems(T);
  renderTotals();
  $("payer").innerHTML = R().people.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("");
  $("payer").value = R().people[payerIndex()].id;
  if (key) document.querySelector(key)?.focus();
}

$("items").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const id = b.closest(".row").dataset.id;
  const pid = R().people[+b.dataset.k]?.id;
  const cur = itemWeights(R(), S.w, id)[+b.dataset.k];
  if (b.dataset.a === "all") delete S.w[id]; // missing = everyone, 1 share
  else if (b.dataset.a === "unev") open.has(id) ? open.delete(id) : open.add(id);
  else if (b.dataset.s) (S.w[id] ??= {})[pid] = Math.max(0, Math.min(MAX_SHARES, cur + +b.dataset.s));
  else if (b.dataset.k) (S.w[id] ??= {})[pid] = cur ? 0 : 1;
  renderSplit();
  save();
});

$("payer").onchange = (e) => {
  S.payer = e.target.value;
  clearMsg();
  renderTotals();
  save();
};

async function copyText(text, okMsg) {
  try {
    await navigator.clipboard.writeText(text);
    $("msg").textContent = okMsg;
    $("fallback").hidden = true;
  } catch {
    $("fallback").value = text;
    $("fallback").hidden = false;
    $("fallback").select();
    $("msg").textContent = "Copy was blocked here, so select the text below and copy it.";
  }
}

$("copy").onclick = () =>
  copyText(summary({ ...R(), title: R().title.trim() || "Receipt" }, S.w, payerIndex()), "Copied — paste it in the group chat.");

$("share").onclick = async () => {
  const before = { share: S.share, shared: S.shared };
  S.share ??= newShareId(); // the example gets an id when first shared
  S.shared = true;
  if (!(await push())) {
    Object.assign(S, before);
    $("msg").textContent = "Couldn't create a share link — sharing needs the server's database.";
    return;
  }
  saveLocal(); // push() just uploaded it
  renderReceipt(itemTotals(R())); // note text changes once shared
  history.replaceState(null, "", "?r=" + S.share);
  await copyText(location.href, "Link copied — anyone with it can see and edit this split.");
};

// Two-tap confirm: first tap arms the button for 3 s, second tap runs the action.
function twoTap(btn, armedLabel, action) {
  const label = btn.textContent;
  let timer = 0;
  const disarm = () => {
    clearTimeout(timer);
    timer = 0;
    btn.textContent = label;
  };
  return () => {
    if (!timer) {
      btn.textContent = armedLabel;
      timer = setTimeout(disarm, 3000);
      return;
    }
    disarm();
    action();
  };
}

$("reset").onclick = twoTap($("reset"), "Tap again to reset", () => {
  S.w = {};
  open.clear();
  renderSplit();
  save();
  $("msg").textContent = "Back to everyone sharing everything.";
});

// ---------- edit view ----------

const numVal = (x) => (Number.isFinite(x) ? x : "");

function field(ref, label, value, attrs = "") {
  return `<label>${label}<input data-ref="${esc(ref)}" value="${esc(value)}" aria-describedby="e:${esc(ref)}" ${attrs}></label><span class="err" id="e:${esc(ref)}"></span>`;
}
const moneyAttrs = `type="number" inputmode="decimal" min="0" step="0.01"`;

function renderEdit() {
  const r = R();
  $("r-title").value = r.title;
  $("r-tax").value = numVal(r.tax);
  $("e-people").innerHTML = r.people
    .map(
      (p, k) => `<li class="prow" style="--c:${p.color}"><i></i><div>${field(`person:${p.id}:name`, `Person ${k + 1}`, p.name, 'autocomplete="off"')}</div>
  <button class="btn danger" data-act="del-person" data-id="${esc(p.id)}" aria-label="Remove ${esc(p.name || `person ${k + 1}`)}"${r.people.length === 1 ? " disabled" : ""}>Remove</button></li>`,
    )
    .join("");
  $("e-items").innerHTML = r.items
    .map((i, k) => {
      const ref = (fld) => `item:${i.id}:${fld}`;
      const chk = (fld, label) =>
        `<label class="chk"><input type="checkbox" data-ref="${esc(ref(fld))}"${i[fld] ? " checked" : ""}>${label}</label>`;
      const name = i.name || `item ${k + 1}`;
      return `<li class="icard">
  <div class="wide">${field(ref("name"), `Item ${k + 1}`, i.name, 'autocomplete="off"')}</div>
  <div>${field(ref("price"), "Price ($)", numVal(i.price), moneyAttrs)}</div>
  <div>${field(ref("deposit"), "Deposit ($)", numVal(i.deposit) || "", moneyAttrs)}</div>
  <div>${field(ref("coupon"), "Coupon ($)", numVal(i.coupon) || "", moneyAttrs)}</div>
  ${chk("taxable", "Taxable")}${chk("extra", "Extra (not on receipt)")}
  <div class="acts"><button class="btn" data-act="dup-item" data-id="${esc(i.id)}" aria-label="Duplicate ${esc(name)}">Duplicate</button><button class="btn danger" data-act="del-item" data-id="${esc(i.id)}" aria-label="Remove ${esc(name)}">Remove</button></div>
</li>`;
    })
    .join("");
  refreshEdit();
}

// Cheap refresh while typing: errors and totals only, so inputs keep focus and caret.
function refreshEdit() {
  const errors = validate(R());
  for (const el of document.querySelectorAll("#edit-view [data-ref]")) el.removeAttribute("aria-invalid");
  for (const el of document.querySelectorAll("#edit-view .err")) el.textContent = "";
  const general = [];
  for (const e of errors) {
    const input = [...document.querySelectorAll("#edit-view [data-ref]")].find((el) => el.dataset.ref === e.ref);
    const msg = $("e:" + e.ref);
    if (input && msg) {
      input.setAttribute("aria-invalid", "true");
      msg.textContent = e.msg;
    } else general.push(e.msg);
  }
  $("e-errors").textContent = general.join(" · ");
  if (errors.length) {
    $("e-totals").innerHTML = `<div><span>Fix ${errors.length} problem${errors.length === 1 ? "" : "s"} to see totals</span><span></span></div>`;
  } else {
    const T = itemTotals(R());
    const rate = T.taxBase ? ` (${((T.tax / T.taxBase) * 100).toFixed(2)}% of ${f(T.taxBase)} taxable)` : "";
    $("e-totals").innerHTML = footHTML(T) + `<div><span>Tax rate${esc(rate) || ": no tax"}</span><span></span></div>`;
  }
  return errors;
}

function parse(el, ref) {
  if (el.type === "checkbox") return el.checked;
  if (el.type !== "number") return el.value;
  if (el.value === "") return ref.endsWith(":deposit") || ref.endsWith(":coupon") ? 0 : NaN;
  return el.valueAsNumber; // NaN when the browser can't parse it
}

$("edit-view").addEventListener("input", (e) => {
  const el = e.target;
  const ref = el.dataset.ref;
  if (!ref) return;
  const [kind, id, fld] = ref.split(":");
  const v = parse(el, ref);
  if (kind === "title" || kind === "tax") R()[kind] = v;
  else if (kind === "person") R().people.find((p) => p.id === id)[fld] = v;
  else if (kind === "item") R().items.find((i) => i.id === id)[fld] = v;
  refreshEdit();
  save();
});

const focusRef = (ref) => [...document.querySelectorAll("#edit-view [data-ref]")].find((el) => el.dataset.ref === ref)?.focus();

$("edit-view").addEventListener("click", (e) => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const r = R();
  const id = b.dataset.id;
  switch (b.dataset.act) {
    case "add-person": {
      const used = new Set(r.people.map((p) => p.color));
      const color = PALETTE.find((c) => !used.has(c)) ?? PALETTE[r.people.length % PALETTE.length];
      const p = { id: uid(), name: "", color };
      r.people.push(p);
      renderEdit();
      focusRef(`person:${p.id}:name`);
      break;
    }
    case "del-person":
      r.people = r.people.filter((p) => p.id !== id);
      for (const row of Object.values(S.w)) delete row[id];
      if (S.payer === id) S.payer = r.people[0]?.id;
      renderEdit();
      document.querySelector('[data-act="add-person"]').focus();
      break;
    case "add-item": {
      const i = blankItem();
      r.items.push(i);
      renderEdit();
      focusRef(`item:${i.id}:name`);
      break;
    }
    case "dup-item": {
      const at = r.items.findIndex((i) => i.id === id);
      const copy = { ...r.items[at], id: uid() };
      r.items.splice(at + 1, 0, copy);
      if (S.w[id]) S.w[copy.id] = { ...S.w[id] };
      renderEdit();
      focusRef(`item:${copy.id}:name`);
      break;
    }
    case "del-item":
      r.items = r.items.filter((i) => i.id !== id);
      delete S.w[id];
      open.delete(id);
      renderEdit();
      document.querySelector('[data-act="add-item"]').focus();
      break;
    default:
      return;
  }
  save();
});

// ---------- mode switch ----------

function setMode(mode) {
  if (mode === "split") {
    const errors = refreshEdit();
    if (errors.length) {
      S.mode = "edit";
      renderAll();
      $("e-errors").textContent = `Fix ${errors.length} problem${errors.length === 1 ? "" : "s"} before splitting. ` + $("e-errors").textContent;
      const first = document.querySelector('#edit-view [aria-invalid="true"]');
      (first ?? $("e-errors")).focus?.();
      return;
    }
  }
  S.mode = mode;
  renderAll();
  save();
}

document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-mode]");
  if (b) setMode(b.dataset.mode);
});

function renderAll() {
  renderHead();
  if (S.mode === "edit") renderEdit();
  else renderSplit();
}

// ---------- pages ----------

function showSplit(state) {
  S = state;
  open.clear();
  $("home-view").hidden = true;
  $("receipt-view").hidden = false;
  setSync(S.shared ? "Shared — changes save for everyone with the link" : "");
  renderAll();
}

const dateFmt = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

function showHome(message = "") {
  S = null;
  document.title = "Splitly";
  $("receipt-view").hidden = true;
  $("home-view").hidden = false;
  if (location.search) history.replaceState(null, "", location.pathname);
  $("home-msg").textContent = message;
  renderRecent();
}

function renderRecent() {
  const list = readRecent();
  $("recent-empty").hidden = list.length > 0;
  $("recent").innerHTML = list
    .map((e) => {
      const title = e.title || "Untitled split";
      const meta = [
        `${e.people} ${e.people === 1 ? "person" : "people"}`,
        e.shared ? "Shared" : "This device only",
        dateFmt.format(e.at),
      ].join(" · ");
      return `<li><a href="?r=${encodeURIComponent(e.id)}"><span class="nm">${esc(title)}</span><span class="mono">${Number.isFinite(e.total) ? f(e.total) : "—"}</span><span class="meta">${meta}</span></a><button class="tool danger" data-forget="${esc(e.id)}" aria-label="Remove ${esc(title)} from this device">Remove</button></li>`;
    })
    .join("");
}

// Remove: two taps, since an unshared split exists nowhere else.
$("recent").addEventListener("click", (e) => {
  const b = e.target.closest("[data-forget]");
  if (!b) return;
  if (b.dataset.armed) {
    forget(b.dataset.forget);
    renderRecent();
    (document.querySelector("#recent [data-forget]") ?? $("start")).focus();
    return;
  }
  b.dataset.armed = "1";
  b.textContent = "Tap again";
  setTimeout(() => {
    if (b.isConnected) {
      delete b.dataset.armed;
      b.textContent = "Remove";
    }
  }, 3000);
});

$("start").onclick = () => {
  const state = blankState(newShareId());
  writeState(state);
  location.assign("?r=" + state.share); // a real navigation, so Back returns home
};

// ---------- boot ----------

migrateV1();
const params = new URLSearchParams(location.search);
const rid = params.get("r");
if (rid && SHARE_ID.test(rid)) openSplit(rid);
else if (params.has("demo")) showSplit(readState(null) ?? demoState());
else showHome(rid ? "That link doesn't look right." : "");
