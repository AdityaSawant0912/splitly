// applyOps(split, ops) → new split, or throws PatchError. buildSplit(createBody) → stored fields. Pure: server and page.
import { LIMITS } from "./config.js";
import { PALETTE, uniqueSlug } from "./agentIds.js";
import { describeChanges, finishedUnchanged } from "./history.js";

export class PatchError extends Error {
  constructor(message, { status = 422, code = "bad_operation", opIndex, path } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.opIndex = opIndex;
    this.path = path;
  }
}
const fail = (message, extra) => {
  throw new PatchError(message, extra);
};

const list = (xs) => xs.map((m) => `${m.name} (${m.id})`).join(", ");

export function resolveMember(members, ref) {
  const r = String(ref).trim();
  const byId = members.find((m) => m.id === r);
  if (byId) return byId.id;
  const byName = members.filter((m) => m.name.toLowerCase() === r.toLowerCase());
  if (byName.length === 1) return byName[0].id;
  if (byName.length) fail(`"${ref}" matches more than one member: ${list(byName)}. Use the id.`);
  fail(`No member "${ref}". Members are: ${list(members)}.`);
}

function selectItems(items, sel) {
  if (sel.all) return items;
  if (sel.ids) {
    const missing = sel.ids.filter((id) => !items.some((i) => i.id === id));
    if (missing.length) fail(`No item with id ${missing.map((m) => `"${m}"`).join(", ")}. Read the split to get item ids.`);
    return items.filter((i) => sel.ids.includes(i.id));
  }
  const q = sel.nameContains.toLowerCase();
  const hit = items.filter((i) => i.name.toLowerCase().includes(q) || i.rawName?.toLowerCase().includes(q));
  if (!hit.length) fail(`No item name contains "${sel.nameContains}".`);
  return hit;
}

const everyone = (members) => Object.fromEntries(members.map((m) => [m.id, 1]));

// Weights keyed by member id; zeros are dropped because a missing key already means 0.
function resolveShares(members, shares) {
  const out = {};
  for (const [ref, w] of Object.entries(shares)) {
    const id = resolveMember(members, ref);
    if (w > 0) out[id] = w;
    else delete out[id];
  }
  return out;
}

const nextColor = (members) => PALETTE.find((c) => !members.some((m) => m.color === c)) ?? PALETTE[members.length % PALETTE.length];

// Items without shares: everyone, unless the create body said defaultShares "none".
function newItem(split, input, fallback = "everyone") {
  const { shares, ...fields } = input;
  const id = uniqueSlug(fields.name, new Set(split.items.map((i) => i.id)), "item");
  return { id, ...fields, shares: shares ? resolveShares(split.members, shares) : fallback === "none" ? {} : everyone(split.members) };
}

const handlers = {
  set_members(s, op) {
    const ids = (op.only ?? op.add ?? op.remove).map((r) => resolveMember(s.members, r));
    for (const item of selectItems(s.items, op.items)) {
      if (op.only) item.shares = Object.fromEntries(ids.map((id) => [id, 1]));
      else if (op.add) for (const id of ids) item.shares[id] ||= 1;
      else for (const id of ids) delete item.shares[id];
    }
  },
  set_shares(s, op) {
    const shares = resolveShares(s.members, op.shares);
    for (const item of selectItems(s.items, op.items)) item.shares = { ...shares };
  },
  share_all(s, op) {
    for (const item of selectItems(s.items, op.items)) item.shares = everyone(s.members);
  },
  add_item(s, op) {
    const item = newItem(s, op.item);
    if (op.after == null) return void s.items.push(item);
    const at = s.items.findIndex((i) => i.id === op.after);
    if (at < 0) fail(`No item with id "${op.after}" to insert after.`);
    s.items.splice(at + 1, 0, item);
  },
  update_item(s, op) {
    const item = s.items.find((i) => i.id === op.id);
    if (!item) fail(`No item with id "${op.id}".`);
    Object.assign(item, op.fields);
    if (item.discountCents > item.priceCents) fail(`${item.name}: discountCents (${item.discountCents}) can't be more than priceCents (${item.priceCents}).`);
  },
  remove_item(s, op) {
    if (!s.items.some((i) => i.id === op.id)) fail(`No item with id "${op.id}".`);
    if (s.items.length === 1) fail("Can't remove the last item.");
    s.items = s.items.filter((i) => i.id !== op.id);
  },
  add_member(s, op) {
    const id = uniqueSlug(op.name, new Set(s.members.map((m) => m.id)), "member");
    s.members.push({ id, name: op.name, color: nextColor(s.members) });
    // Joining late: they share fees, not groceries bought before they joined.
    for (const item of s.items) if (item.kind === "fee") item.shares[id] = 1;
  },
  rename_member(s, op) {
    s.members.find((m) => m.id === resolveMember(s.members, op.member)).name = op.name;
  },
  remove_member(s, op) {
    const id = resolveMember(s.members, op.member);
    if (s.members.length === 1) fail("Can't remove the last member.");
    s.members = s.members.filter((m) => m.id !== id);
    for (const item of s.items) delete item.shares[id]; // an item left with nobody shows as unassigned
    if (s.paidBy === id) delete s.paidBy;
  },
  set_tax(s, op) {
    s.tax = op.tax;
  },
  set_meta(s, op) {
    for (const key of ["title", "store", "date", "currency", "paidBy", "receipt"]) {
      if (!(key in op)) continue;
      if (op[key] === null) delete s[key];
      else s[key] = key === "paidBy" ? resolveMember(s.members, op[key]) : op[key];
    }
  },
  reset_shares(s) {
    for (const item of s.items) item.shares = everyone(s.members);
  },
  // Edits stay open after this; the timeline flags them as made after the finish.
  mark_finished(s, op, now) {
    s.finishedAt = now;
  },
};

function checkSize(s) {
  if (s.items.length > LIMITS.items) fail(`At most ${LIMITS.items} items.`, { status: 413, code: "too_large" });
  if (s.members.length > LIMITS.members) fail(`At most ${LIMITS.members} members.`, { status: 413, code: "too_large" });
}

// Ops apply in order to a copy; any failure means nothing changes.
export function applyOps(split, ops, now = new Date()) {
  const s = structuredClone(split);
  ops.forEach((op, opIndex) => {
    try {
      // Finishing again needs a change since the last finish: earlier in this batch, or in an earlier write.
      if (op.op === "mark_finished" && finishedUnchanged(split) && !describeChanges(split, s).length)
        fail("Already marked finished and nothing has changed since. Make a change first, then mark it finished again.", { code: "no_changes" });
      handlers[op.op](s, op, now);
    } catch (err) {
      if (err instanceof PatchError) err.opIndex ??= opIndex;
      throw err;
    }
  });
  checkSize(s);
  return s;
}

// A validated create body → the stored split fields (no id, version or dates).
export function buildSplit(body) {
  const taken = new Set();
  const members = body.members.map((m, k) => {
    const name = typeof m === "string" ? m : m.name;
    return { id: uniqueSlug(name, taken, "member"), name, color: PALETTE[k % PALETTE.length] };
  });
  const split = { title: body.title, currency: body.currency, members, items: [], tax: body.tax };
  for (const key of ["store", "date", "receipt"]) if (body[key] != null) split[key] = body[key];
  body.items.forEach((input, k) => {
    try {
      split.items.push(newItem(split, input, body.defaultShares));
    } catch (err) {
      if (err instanceof PatchError) err.path ??= ["items", k, "shares"];
      throw err;
    }
  });
  if (body.paidBy != null) {
    try {
      split.paidBy = resolveMember(members, body.paidBy);
    } catch (err) {
      err.path = ["paidBy"];
      throw err;
    }
  }
  return split;
}
