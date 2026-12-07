import { test } from "node:test";
import assert from "node:assert/strict";
import { sortPeople } from "../lib/people.js";

const members = ["a", "b", "c", "d"].map((id) => ({ id }));

test("sortPeople: by amount, ties keep previous order, people with no items last in member order", () => {
  const owed = { a: 100, b: 300, c: 0, d: 100 };
  const items = { a: 2, b: 3, c: 0, d: 1 };
  assert.deepEqual(sortPeople([], members, owed, items), ["b", "a", "d", "c"]);
  assert.deepEqual(sortPeople(["d", "b", "a", "c"], members, owed, items), ["b", "d", "a", "c"]);
  assert.deepEqual(sortPeople(["b", "a"], members, { a: 0, b: 0, c: 0, d: 0 }, {}), ["a", "b", "c", "d"]);
});
