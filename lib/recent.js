// Splits opened on this device, for the home page list. Only ids and labels; the splits live on the server.
import { SPLIT_ID } from "./agentIds.js";

const KEY = "splitly:splits";
const MAX = 50;
// Left behind by the old local-first editor (/r), removed in PRD 010.
const LEGACY = ["splitly:recent", "splitly:demo", "splitly:v1", "splitly:costco-1206"];

export function readRecent() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY));
    if (!Array.isArray(list)) return [];
    return list
      .filter((e) => e && SPLIT_ID.test(e.id))
      .map((e) => ({ id: e.id, title: String(e.title ?? "").slice(0, 80), people: Number(e.people) || 0, at: Number(e.at) || 0 }));
  } catch {
    return [];
  }
}

const save = (list) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
  } catch {} // private mode or full: the list is a convenience
};

export const remember = ({ id, title, people }) => save([{ id, title, people, at: Date.now() }, ...readRecent().filter((e) => e.id !== id)]);

export const forget = (id) => save(readRecent().filter((e) => e.id !== id));

// Undo for forget: puts the entry back where its timestamp sorts it.
export const restore = (entry) => save([...readRecent().filter((e) => e.id !== entry.id), entry].sort((a, b) => b.at - a.at));

// Runs fn over items, at most `limit` at a time (the home page fetches each saved split's details).
export async function eachLimit(items, limit, fn) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await fn(items[next++]);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

export function dropLegacy() {
  try {
    for (const k of LEGACY) localStorage.removeItem(k);
    for (let i = localStorage.length - 1; i >= 0; i--) if (localStorage.key(i)?.startsWith("splitly:r:")) localStorage.removeItem(localStorage.key(i));
  } catch {}
}
