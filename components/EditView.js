"use client";

import { useEffect, useRef } from "react";
import { itemTotals, validate, money as f } from "@/lib/split";
import { uid } from "@/lib/ids";
import { PALETTE, blankItem } from "@/lib/store";
import { Totals } from "./SplitView";

const numVal = (x) => (Number.isFinite(x) ? x : "");
const moneyAttrs = { type: "number", inputMode: "decimal", min: 0, step: 0.01 };

function parse(el, ref) {
  if (el.type === "checkbox") return el.checked;
  if (el.type !== "number") return el.value;
  if (el.value === "") return ref.endsWith(":deposit") || ref.endsWith(":coupon") ? 0 : NaN;
  return el.valueAsNumber; // NaN when the browser can't parse it
}

// Inputs are uncontrolled (defaultValue): re-rendering while typing must not move the caret or eat "0." in a number field.
// The parent remounts this view (key) when the receipt is replaced wholesale.
export default function EditView({ S, change, blocked, onDone }) {
  const root = useRef(null);
  const focusNext = useRef(null); // data-ref to focus after the next render
  const r = S.receipt;
  const errors = validate(r);
  const errorFor = Object.fromEntries(errors.map((e) => [e.ref, e.msg]));
  const general = errors.filter((e) => !e.ref.includes(":") && e.ref !== "tax" && e.ref !== "title").map((e) => e.msg);

  useEffect(() => {
    const want = focusNext.current;
    focusNext.current = null;
    if (want) [...root.current.querySelectorAll("[data-ref],[data-act]")].find((el) => el.dataset.ref === want || el.dataset.act === want)?.focus();
  });

  // Leaving edit mode was refused: take the user to the first problem.
  useEffect(() => {
    if (blocked) root.current.querySelector('[aria-invalid="true"]')?.focus();
  }, [blocked]);

  // Text and number fields report through the section's input event; checkboxes have their own onChange
  // (some browsers don't fire input for them).
  function onInput(e) {
    if (e.target.type !== "checkbox") onField(e.target);
  }
  function onField(el) {
    const ref = el.dataset.ref;
    if (!ref) return;
    const [kind, id, fld] = ref.split(":");
    const v = parse(el, ref);
    change((s) => {
      if (kind === "title" || kind === "tax") s.receipt[kind] = v;
      else if (kind === "person") s.receipt.people.find((p) => p.id === id)[fld] = v;
      else if (kind === "item") s.receipt.items.find((i) => i.id === id)[fld] = v;
    });
  }

  function addPerson() {
    const used = new Set(r.people.map((p) => p.color));
    const p = { id: uid(), name: "", color: PALETTE.find((c) => !used.has(c)) ?? PALETTE[r.people.length % PALETTE.length] };
    focusNext.current = `person:${p.id}:name`;
    change((s) => void s.receipt.people.push(p));
  }
  function removePerson(id) {
    focusNext.current = "add-person";
    change((s) => {
      s.receipt.people = s.receipt.people.filter((p) => p.id !== id);
      for (const row of Object.values(s.w)) delete row[id];
      if (s.payer === id) s.payer = s.receipt.people[0]?.id;
    });
  }
  function addItem() {
    const i = blankItem();
    focusNext.current = `item:${i.id}:name`;
    change((s) => void s.receipt.items.push(i));
  }
  function duplicateItem(id) {
    const copyId = uid();
    focusNext.current = `item:${copyId}:name`;
    change((s) => {
      const at = s.receipt.items.findIndex((i) => i.id === id);
      s.receipt.items.splice(at + 1, 0, { ...s.receipt.items[at], id: copyId });
      if (s.w[id]) s.w[copyId] = { ...s.w[id] };
    });
  }
  function removeItem(id) {
    focusNext.current = "add-item";
    change((s) => {
      s.receipt.items = s.receipt.items.filter((i) => i.id !== id);
      delete s.w[id];
    });
  }

  const field = (ref, label, value, attrs = {}) => (
    <>
      <label>
        {label}
        <input data-ref={ref} defaultValue={value} aria-invalid={errorFor[ref] ? true : undefined} aria-describedby={`e:${ref}`} autoComplete="off" {...attrs} />
      </label>
      <span className="err" id={`e:${ref}`}>
        {errorFor[ref]}
      </span>
    </>
  );

  let totals;
  if (errors.length) totals = <div><span>Fix {errors.length} problem{errors.length === 1 ? "" : "s"} to see totals</span><span /></div>;
  else {
    const T = itemTotals(r);
    totals = (
      <>
        <Totals T={T} />
        <div>
          <span>{T.taxBase ? `Tax rate (${((T.tax / T.taxBase) * 100).toFixed(2)}% of ${f(T.taxBase)} taxable)` : "Tax rate: no tax"}</span>
          <span />
        </div>
      </>
    );
  }

  return (
    <section className="edit" id="edit-view" aria-label="Edit receipt" ref={root} onInput={onInput}>
      {field("title", "Shop", r.title)}
      <h2>People</h2>
      <ul id="e-people">
        {r.people.map((p, k) => (
          <li className="prow" style={{ "--c": p.color }} key={p.id}>
            <i />
            <div>{field(`person:${p.id}:name`, `Person ${k + 1}`, p.name)}</div>
            <button className="btn danger" data-act="del-person" data-id={p.id} aria-label={`Remove ${p.name || `person ${k + 1}`}`} disabled={r.people.length === 1} onClick={() => removePerson(p.id)}>
              Remove
            </button>
          </li>
        ))}
      </ul>
      <button className="btn" data-act="add-person" onClick={addPerson}>
        Add person
      </button>

      <h2>Items</h2>
      <ul id="e-items">
        {r.items.map((i, k) => {
          const ref = (fld) => `item:${i.id}:${fld}`;
          const name = i.name || `item ${k + 1}`;
          const chk = (fld, label) => (
            <label className="chk">
              <input type="checkbox" data-ref={ref(fld)} defaultChecked={i[fld]} onChange={(e) => onField(e.target)} />
              {label}
            </label>
          );
          return (
            <li className="icard" key={i.id}>
              <div className="wide">{field(ref("name"), `Item ${k + 1}`, i.name)}</div>
              <div>{field(ref("price"), "Price ($)", numVal(i.price), moneyAttrs)}</div>
              <div>{field(ref("deposit"), "Deposit ($)", numVal(i.deposit) || "", moneyAttrs)}</div>
              <div>{field(ref("coupon"), "Coupon ($)", numVal(i.coupon) || "", moneyAttrs)}</div>
              {chk("taxable", "Taxable")}
              {chk("extra", "Extra (not on receipt)")}
              <div className="acts">
                <button className="btn" data-act="dup-item" data-id={i.id} aria-label={`Duplicate ${name}`} onClick={() => duplicateItem(i.id)}>
                  Duplicate
                </button>
                <button className="btn danger" data-act="del-item" data-id={i.id} aria-label={`Remove ${name}`} onClick={() => removeItem(i.id)}>
                  Remove
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <button className="btn" data-act="add-item" onClick={addItem}>
        Add item
      </button>

      <h2>Tax and totals</h2>
      {field("tax", "Tax on the receipt ($)", numVal(r.tax), moneyAttrs)}
      <div className="foot mono" id="e-totals" style={{ marginTop: 12 }}>
        {totals}
      </div>
      <p className="errors" id="e-errors" role="status">
        {[blocked && errors.length ? `Fix ${errors.length} problem${errors.length === 1 ? "" : "s"} before splitting.` : "", ...general].filter(Boolean).join(" · ")}
      </p>
      <div className="btns">
        <button className="btn pri" data-mode="split" onClick={onDone}>
          Done — split it
        </button>
      </div>
    </section>
  );
}
