import { itemTotals, defaultWeights, split, summary, money as f } from "./split.js";
import receipt from "./receipts/costco-1206.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const sum = (xs) => xs.reduce((a, b) => a + b, 0);

const MAX_SHARES = 9;
const KEY = "splitly:" + receipt.id;
const people = receipt.people;
const n = people.length;
const T = itemTotals(receipt);

const validW = (w) => Array.isArray(w) && w.length === n && w.every((x) => Number.isInteger(x) && x >= 0 && x <= MAX_SHARES);

const fresh = () => ({ w: defaultWeights(receipt), payer: receipt.payer ?? 0 });

function load() {
  const S = fresh();
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    for (const i of receipt.items) if (validW(s?.w?.[i.id])) S.w[i.id] = s.w[i.id];
    if (Number.isInteger(s?.payer) && s.payer >= 0 && s.payer < n) S.payer = s.payer;
  } catch {}
  return S;
}
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
  } catch {}
};

let S = load();
const open = new Set(); // items with the Uneven panel open

function renderStatic() {
  const onReceipt = T.items.length - T.extras.length;
  document.title = `${receipt.title} split · Splitly`;
  $("title").textContent = `${receipt.title} run, split ${n} ways`;
  $("lede").innerHTML = `Every item starts shared by everyone. Tap names to take people off an item, or use <b>Uneven</b> for things like 2 shares vs 1. Tax and bottle deposits stay with the item they belong to.`;
  $("rhead").innerHTML = `<span>${onReceipt} receipt items${T.extras.map((e) => " + " + esc(e.name)).join("")}</span><span class="mono">${f(T.grandTotal)}</span>`;
  const line = (a, b, cls = "") => `<div${cls ? ` class="${cls}"` : ""}><span>${esc(a)}</span><span>${f(b)}</span></div>`;
  $("foot").innerHTML =
    line("Subtotal", T.subtotal) +
    line("Tax", T.tax) +
    line("Receipt total", T.receiptTotal) +
    T.extras.map((e) => line(e.name, e.total)).join("") +
    line("Grand total", T.grandTotal, "g");
  const rate = T.taxBase ? ((T.tax / T.taxBase) * 100).toFixed(2) + "%" : "0%";
  $("note").textContent = `Tax works out to ${rate} on taxable items, charged on full price before coupons, and stays with each taxable item. Per-person amounts are rounded so they always add up to the exact total. Your choices are saved in this browser only.`;
}

function renderItems() {
  $("items").innerHTML = T.items
    .map((i) => {
      const w = S.w[i.id];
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
        `<button class="chip" style="--c:${esc(p.color)}" data-k="${k}" aria-pressed="${w[k] > 0}">${esc(p.name)}${w[k] > 1 ? `<sup>×${w[k]}</sup>` : ""}</button>`,
    )
    .join("")}<button class="tool" data-a="all">All</button><button class="tool" data-a="unev" aria-expanded="${isOpen}">Uneven</button></div>
  <div class="unev"${isOpen ? "" : " hidden"}>${people
    .map(
      (p, k) =>
        `<div class="st" style="--c:${esc(p.color)}"><span><i></i>${esc(p.name)}</span><div><button data-s="-1" data-k="${k}" aria-label="One less share for ${esc(p.name)}">−</button><b class="mono">${w[k]}</b><button data-s="1" data-k="${k}" aria-label="One more share for ${esc(p.name)}">+</button></div></div>`,
    )
    .join("")}</div>
</li>`;
    })
    .join("");
}

function renderTotals() {
  const r = split(receipt, S.w);
  const amt = r.cents.map((c) => c / 100);
  const max = Math.max(...amt, 1);
  $("people").innerHTML = people
    .map(
      (p, k) =>
        `<div class="card" style="--c:${esc(p.color)}"><div class="who"><i></i><span>${esc(p.name)}</span></div><div class="amt mono">${f(amt[k])}</div><div class="n">${r.counts[k]} item${r.counts[k] === 1 ? "" : "s"}</div><div class="bar"><b style="width:${(amt[k] / max) * 100}%"></b></div></div>`,
    )
    .join("");
  const assigned = sum(r.cents) / 100;
  $("check").innerHTML =
    r.unassigned > 0
      ? `<span class="bad">${f(r.unassigned)} not assigned to anyone</span><span>Assigned: ${f(assigned)} of ${f(T.grandTotal)}</span>`
      : `<span class="ok">Adds up to ${f(assigned)}</span><span>${T.extras.length ? "receipt + extras" : "receipt total"}</span>`;
  const paid = esc(people[S.payer].name);
  $("owes").innerHTML =
    people
      .map((p, k) => (k === S.payer || !r.cents[k] ? "" : `<li><span>${esc(p.name)} owes ${paid}</span><span class="mono">${f(amt[k])}</span></li>`))
      .join("") || `<li><span>Nobody owes ${paid} anything</span><span></span></li>`;
  return r;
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

function render() {
  const key = focusKey(document.activeElement);
  clearMsg();
  renderItems();
  renderTotals();
  save();
  if (key) document.querySelector(key)?.focus();
}

$("items").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const id = b.closest(".row").dataset.id;
  const w = S.w[id];
  const k = +b.dataset.k;
  if (b.dataset.a === "all") S.w[id] = people.map(() => 1);
  else if (b.dataset.a === "unev") open.has(id) ? open.delete(id) : open.add(id);
  else if (b.dataset.s) w[k] = Math.max(0, Math.min(MAX_SHARES, w[k] + +b.dataset.s));
  else if (b.dataset.k) w[k] = w[k] ? 0 : 1;
  render();
});

$("payer").innerHTML = people.map((p, k) => `<option value="${k}">${esc(p.name)}</option>`).join("");
$("payer").value = S.payer;
$("payer").onchange = (e) => {
  S.payer = +e.target.value;
  clearMsg();
  renderTotals();
  save();
};

$("copy").onclick = async () => {
  const text = summary(receipt, S.w, S.payer);
  try {
    await navigator.clipboard.writeText(text);
    $("msg").textContent = "Copied — paste it in the group chat.";
    $("fallback").hidden = true;
  } catch {
    $("fallback").value = text;
    $("fallback").hidden = false;
    $("fallback").select();
    $("msg").textContent = "Copy was blocked here, so select the text below and copy it.";
  }
};

// Two-tap reset: first tap arms for 3 s, second tap resets.
let armTimer = 0;
const disarm = () => {
  clearTimeout(armTimer);
  armTimer = 0;
  $("reset").textContent = "Reset";
};
$("reset").onclick = () => {
  if (!armTimer) {
    $("reset").textContent = "Tap again to reset";
    armTimer = setTimeout(disarm, 3000);
    return;
  }
  disarm();
  S = { ...fresh(), payer: S.payer };
  open.clear();
  render();
  $("msg").textContent = "Back to everyone sharing everything.";
};

renderStatic();
render();
