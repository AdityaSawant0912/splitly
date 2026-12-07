// The only module that reads or writes splits. Every entry point (REST, page, later MCP) goes through here.
// db = { splits, ratelimits } collections (fakes in tests). Returns { status, body?, text? }.
import { APP_URL, LIMITS, RETENTION_DAYS } from "./config.js";
import { CreateSplit, PatchSplit } from "./schema.js";
import { computeSplit } from "./calc.js";
import { applyOps, buildSplit, PatchError } from "./patch.js";
import { newSplitId, SPLIT_ID } from "./agentIds.js";
import { summaryText } from "./summary.js";
import { appendHistory, describeChanges, historyEntries, historyEntry } from "./history.js";

export const fail = (status, code, message, extra = {}) => ({ status, body: { error: { code, message, ...extra } } });
const notFound = () => fail(404, "not_found", "No split with that id. It may have expired after 180 days without changes.");
const zodDetails = (error) => error.issues.map((i) => ({ path: i.path, message: i.message }));
const expiry = (now) => new Date(now.getTime() + RETENTION_DAYS * 86400_000);

export function toView({ _id, expiresAt, ...split }) {
  const computed = computeSplit(split);
  return { id: _id, url: `${APP_URL}/s/${_id}`, version: split.version, split, computed, checks: computed.checks };
}

const tooLarge = (body) =>
  (Array.isArray(body?.items) && body.items.length > LIMITS.items) || (Array.isArray(body?.members) && body.members.length > LIMITS.members);

export async function createSplit(db, raw, via = "api") {
  if (tooLarge(raw)) return fail(413, "too_large", `At most ${LIMITS.items} items and ${LIMITS.members} members.`);
  const parsed = CreateSplit.safeParse(raw);
  if (!parsed.success) return fail(400, "invalid_request", "The body doesn't match the CreateSplit schema.", { details: zodDetails(parsed.error) });
  let split;
  try {
    split = buildSplit(parsed.data);
  } catch (err) {
    if (!(err instanceof PatchError)) throw err;
    return fail(400, "invalid_request", err.message, { details: [{ path: err.path ?? [], message: err.message }] });
  }
  const now = new Date();
  const created = `Created with ${split.items.length} item${split.items.length === 1 ? "" : "s"} and ${split.members.length} ${split.members.length === 1 ? "person" : "people"}`;
  const doc = { _id: newSplitId(), ...split, createdVia: via, version: 1, createdAt: now, updatedAt: now, expiresAt: expiry(now), history: [historyEntry(now, 1, via, [created])] };
  await db.splits.insertOne(doc);
  return { status: 201, body: toView(doc) };
}

export async function getSplit(db, id, sinceVersion) {
  if (!SPLIT_ID.test(id)) return notFound();
  const doc = await db.splits.findOne({ _id: id });
  if (!doc) return notFound();
  if (sinceVersion != null && +sinceVersion === doc.version) return { status: 304 };
  return { status: 200, body: toView(doc) };
}

// Worded for both directions: ifVersion can be behind the split or ahead of it.
const conflict = (expected, current) =>
  fail(409, "version_conflict", `Version mismatch: expected version ${expected}, current is ${current}. Read the split again and redo the change.`, {
    details: { expectedVersion: expected, currentVersion: current },
  });

export async function patchSplit(db, id, raw, via = "api") {
  if (!SPLIT_ID.test(id)) return notFound();
  const parsed = PatchSplit.safeParse(raw);
  if (!parsed.success) {
    const opIndex = parsed.error.issues.find((i) => i.path[0] === "ops" && Number.isInteger(i.path[1]))?.path[1];
    return fail(400, "invalid_request", "The body doesn't match the PatchSplit schema.", { details: zodDetails(parsed.error), ...(opIndex != null && { opIndex }) });
  }
  const { ifVersion, ops } = parsed.data;
  // Optimistic concurrency: write only if the version is still the one we read.
  // Without ifVersion the caller doesn't care, so a lost race is retried on the fresh copy.
  for (let attempt = 0; attempt < 3; attempt++) {
    const doc = await db.splits.findOne({ _id: id });
    if (!doc) return notFound();
    if (ifVersion != null && ifVersion !== doc.version) return conflict(ifVersion, doc.version);
    const now = new Date();
    let next;
    try {
      next = applyOps(doc, ops, now);
    } catch (err) {
      if (!(err instanceof PatchError)) throw err;
      return fail(err.status, err.code, err.message, err.opIndex != null ? { opIndex: err.opIndex } : {});
    }
    const version = doc.version + 1;
    const changes = describeChanges(doc, next);
    if (changes.length) next.history = appendHistory(doc.history, ...historyEntries(now, version, via, changes));
    Object.assign(next, { version, updatedAt: now, expiresAt: expiry(now) });
    const res = await db.splits.replaceOne({ _id: id, version: doc.version }, next);
    if (res.matchedCount === 1) return { status: 200, body: toView(next) };
    if (ifVersion != null) return conflict(ifVersion, (await db.splits.findOne({ _id: id }))?.version ?? doc.version + 1);
  }
  return fail(409, "version_conflict", "The split is changing too fast. Read it again and retry.");
}

export async function getSummary(db, id) {
  if (!SPLIT_ID.test(id)) return notFound();
  const doc = await db.splits.findOne({ _id: id });
  return doc ? { status: 200, text: summaryText(doc) } : notFound();
}
