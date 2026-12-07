// /llms.txt: the one document an agent needs. Built per request so it carries the live APP_URL and op list.
import { APP_NAME, APP_URL, LIMITS, MCP_URL, RATE_LIMITS } from "./config.js";
import { OP_DEFS } from "./schema.js";

const opFields = (fields) => {
  const keys = Object.keys(fields);
  return keys.length ? keys.join(", ") : "no fields";
};

// Complete and self-consistent: its receipt figures match, so it creates with no warnings (tested).
export const EXAMPLE_CREATE = {
  title: "Costco run",
  store: "Costco",
  date: "2026-12-06",
  members: ["Chirag", "Aditya", "Arya"],
  items: [
    { name: "Kirkland Signature Paneer 1", rawName: "KS PANEER", priceCents: 699 },
    { name: "Kirkland Signature Paneer 2", rawName: "KS PANEER", priceCents: 699 },
    { name: "Ghost Energy", rawName: "GHOST ENERGY", priceCents: 2799, discountCents: 700, depositCents: 90, taxable: true },
    { name: "Red Bull", rawName: "RED BULL", priceCents: 4229, depositCents: 120, taxable: true },
    { name: "Membership fee", kind: "fee", priceCents: 7100 },
  ],
  tax: { mode: "allocate", totalCents: 650, basis: "pre_discount" },
  defaultShares: "everyone",
  receipt: { subtotalCents: 7936, taxCents: 650, totalCents: 8586, itemCount: 4 },
  paidBy: "Aditya",
};

// Pretty enough to read, short enough to sit near the top: one key, member list or item per line.
const compactJson = (o) => {
  const line = ([k, v]) =>
    Array.isArray(v) && typeof v[0] === "object"
      ? `  "${k}": [\n${v.map((x) => "    " + JSON.stringify(x)).join(",\n")}\n  ]`
      : `  "${k}": ${JSON.stringify(v)}`;
  return `{\n${Object.entries(o).map(line).join(",\n")}\n}`;
};

export function llmsText() {
  const ops = OP_DEFS.map(([name, fields, description]) => `- \`${name}\` (${opFields(fields)}): ${description}`).join("\n");
  return `# ${APP_NAME}

> ${APP_NAME} splits a shared receipt between people, exact to the cent. You parse the receipt and create the split in one call; people open the link to tap who had what, and you can edit it later on request.

- MCP server (Streamable HTTP, no auth): ${MCP_URL} — tools create_split, get_split, patch_split, get_split_summary. In Claude: Settings → Connectors → Add custom connector, paste that URL.
- REST base URL (same operations, for agents without MCP): ${APP_URL}/api
- OpenAPI 3.1: ${APP_URL}/openapi.json (this file plus the OpenAPI document: ${APP_URL}/llms-full.txt)
- No auth. The split id is the key: anyone with the link can read and edit it. All money is integer cents.

## Quick start

Create a split with one call: \`POST ${APP_URL}/api/splits\` with this JSON body, or MCP tool create_split with it as the arguments. It is complete and valid, and its printed figures match, so it comes back with no warnings. It is for a user who said "everyone shares everything" (\`defaultShares\`); without that, items start with nobody on them and an \`unassigned\` check until you assign them:

\`\`\`json
${compactJson(EXAMPLE_CREATE)}
\`\`\`

The response (201) has \`url\` (give it to the user), \`id\` and \`version\` (for edits), and \`checks\` (fix any \`warn\`). Prices are integer cents. Change it later with \`PATCH ${APP_URL}/api/splits/{id}\` (MCP: patch_split) and a body like \`{"ifVersion": 1, "ops": [{"op": "set_members", "items": {"nameContains": "paneer"}, "remove": ["Chirag"]}]}\`.

## Operations

${ops}

## Workflow

1. Parse the receipt (rules below).
2. \`POST ${APP_URL}/api/splits\` with every item and the printed figures.
3. Read \`checks\` in the response. Fix any \`warn\` with a PATCH (see Verifying).
4. Give the user the \`url\` from the response.
5. When they ask for changes ("Arya didn't have the paneer"), \`PATCH ${APP_URL}/api/splits/{id}\` with named ops.
6. \`GET ${APP_URL}/api/splits/{id}/summary\` returns plain text of who owes whom, ready for a group chat.

## Parsing receipts

- One item per printed line. Keep duplicates as separate items and number repeats in \`name\` ("KS Paneer 1" … "KS Paneer 4"), so different people can take them.
- Expand store codes into readable names (KS 4 GL TRSH → "Kirkland Signature 4-gallon trash bags") and keep the original in \`rawName\`.
- A coupon line that refers to another item (\`/2071934 7.00-\`) becomes \`discountCents\` on that item (a positive number), not a separate line.
- A deposit or CRV line becomes \`depositCents\` on the item directly above it.
- Tax flags differ by store (Costco prints "A", others "T" or "F"). Set \`taxable\` from the flag and send \`"tax": {"mode": "allocate", "totalCents": <printed tax>}\`.
- \`basis\` is \`pre_discount\` (default: tax on the price before coupons) or \`post_discount\`. When the printed tax only adds up one way, pick that one.
- Send the printed \`receipt.subtotalCents\`, \`taxCents\`, \`totalCents\` and \`itemCount\` so the server can check your parsing.
- Fees not on the receipt (a membership, a delivery tip) are items with \`"kind": "fee"\`. They count toward the grand total but not the receipt checks.
- Nothing is assumed about who shares what: an item without \`shares\` belongs to nobody until assigned. Set \`shares\` per item (member name → weight; 2 = double), or send \`"defaultShares": "everyone"\` only when the user said everyone shares everything. Otherwise ask the user who had what and assign with patch ops.
- \`paidBy\` is the member who paid. Members can be referred to by name anywhere.
- Never send card numbers, membership numbers, approval codes, addresses or a date of birth.

## Verifying

Every response has \`checks\`, each \`{code, level, message}\`. \`level: "warn"\` means something doesn't add up; the message says by how much and the likely cause.

- \`subtotal_mismatch\`: items (price - discount + deposit, fees excluded) ≠ printed subtotal. A line is missing, duplicated, misread, or a coupon was missed.
- \`total_mismatch\`: items + tax ≠ printed total.
- \`tax_mismatch\`: only with tax mode \`rate\`; the computed tax is off from the printed tax.
- \`item_count_mismatch\`: number of non-fee items ≠ printed count.
- \`unassigned\`: some items have nobody sharing them.
- \`tax_no_taxable_items\`: tax was given but no item is taxable.

On a warn, re-read the receipt, fix it with PATCH (\`update_item\`, \`add_item\`, \`remove_item\`), and tell the user anything you couldn't resolve.

## Editing on request

| The user says | Op |
|---|---|
| "X doesn't eat Y" / "X didn't have the Y" | \`{"op":"set_members","items":{"nameContains":"Y"},"remove":["X"]}\` |
| "only X and Z had the Y" | \`{"op":"set_members","items":{"nameContains":"Y"},"only":["X","Z"]}\` |
| "X had two" / "X had twice as much" | \`{"op":"set_shares","items":{"ids":["…"]},"shares":{"X":2,"Z":1}}\` |
| "everyone shared the Y" | \`{"op":"share_all","items":{"nameContains":"Y"}}\` |
| "add the membership" | \`{"op":"add_item","item":{"name":"Membership fee","kind":"fee","priceCents":6500}}\` |
| "the Y was 5.99" | \`{"op":"update_item","id":"…","fields":{"priceCents":599}}\` |
| "I paid" / "X paid" | \`{"op":"set_meta","paidBy":"X"}\` |
| "add Sam" / "Sam isn't coming" | \`{"op":"add_member","name":"Sam"}\` / \`{"op":"remove_member","member":"Sam"}\` |
| "start over" | \`{"op":"reset_shares"}\` |
| "we're done" / "looks right" | \`{"op":"mark_finished"}\` (edits stay allowed; the timeline shows them as after the finish. Finishing again needs at least one change since the last finish, else 422 \`no_changes\`) |

PATCH body: \`{"ifVersion": <version from your last read>, "ops": [ … ]}\`. Ops apply in order, all or nothing. Items are selected by \`{"ids":[…]}\`, \`{"nameContains":"…"}\` (case-insensitive, matches name or rawName) or \`{"all":true}\`; a selector that matches nothing is an error. If the user may have changed the split in the browser, GET it first.

## Example edit

After the create above, "Chirag doesn't eat paneer, and Arya had double the Red Bull". Item ids are slugs of the names ("kirkland-signature-paneer-2", "red-bull"); member ids are slugs too ("chirag"):

\`\`\`json
PATCH ${APP_URL}/api/splits/{id}
{
  "ifVersion": 1,
  "ops": [
    { "op": "set_members", "items": { "nameContains": "paneer" }, "remove": ["Chirag"] },
    { "op": "set_shares", "items": { "ids": ["red-bull"] }, "shares": { "Arya": 2, "Aditya": 1, "Chirag": 1 } }
  ]
}
\`\`\`

## Timeline

\`split.history\` lists every change, oldest first: \`{at (UTC), version, via: "web" | "mcp" | "api", changes: ["Tomatoes: moved from Aditya to Chirag", …]}\`. \`split.finishedAt\` is set by \`mark_finished\`; each finish is its own history entry with changes \`["Marked finished"]\`. When the user asks what changed, read the history instead of comparing versions yourself.

## Limits and errors

Errors look like \`{"error": {"code", "message", "opIndex"?, "details"?}}\`.

| Status | code | Meaning |
|---|---|---|
| 400 | invalid_request | Body doesn't match the schema (details lists the paths), or names an unknown member |
| 404 | not_found | No split with that id (splits expire 180 days after their last change) |
| 409 | version_conflict | ifVersion doesn't match the current version (details has both). GET the split and redo the change, once |
| 413 | too_large | Over ${LIMITS.bodyBytes / 1024} KB, ${LIMITS.items} items or ${LIMITS.members} members |
| 422 | bad_operation | An op can't apply (unknown member or item id, nothing matched); opIndex says which. Nothing was saved |
| 429 | rate_limited | Per IP per hour: ${RATE_LIMITS.create} creates, ${RATE_LIMITS.patch} patches, ${RATE_LIMITS.read} reads (${RATE_LIMITS.poll} with sinceVersion). Wait for Retry-After |

Other limits: titles ${LIMITS.title} chars, item names ${LIMITS.itemName}, member names ${LIMITS.memberName}, notes ${LIMITS.note}, prices up to ${LIMITS.priceCents} cents, weights 0–${LIMITS.weight}.
`;
}
