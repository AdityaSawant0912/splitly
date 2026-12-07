// One schema source for request validation, the stored shape and the OpenAPI document.
import { z } from "zod";
import { LIMITS } from "./config.js";

// Schemas registered here become #/components/schemas/<id> in /openapi.json.
export const requestSchemas = z.registry();
export const responseSchemas = z.registry();

const cents = (what) => z.number().int().min(0).max(LIMITS.priceCents).describe(`${what}, in integer cents`);
const Weight = z.number().int().min(0).max(LIMITS.weight).describe("Share weight: 0 = not sharing, 1 = one share, 2 = twice as much");
const MemberName = z.string().trim().min(1).max(LIMITS.memberName);
export const MemberRef = z.string().trim().min(1).max(LIMITS.memberName).describe("A member id or name (names match case-insensitively)");
const Basis = z.enum(["pre_discount", "post_discount"]).describe("Whether tax is charged on the price before or after the line's discount");

export const Tax = z
  .discriminatedUnion("mode", [
    z.object({ mode: z.literal("allocate"), totalCents: cents("Printed tax total"), basis: Basis.default("pre_discount") }).strict(),
    z.object({ mode: z.literal("rate"), ratePercent: z.number().min(0).max(100), basis: Basis.default("pre_discount") }).strict(),
    z.object({ mode: z.literal("none") }).strict(),
  ])
  .describe("allocate: spread the printed tax over taxable items by their base. rate: apply a percentage. none: no tax.");
requestSchemas.add(Tax, { id: "Tax" });

export const ReceiptFigures = z
  .object({
    subtotalCents: cents("Printed subtotal").optional(),
    taxCents: cents("Printed tax").optional(),
    totalCents: cents("Printed total").optional(),
    itemCount: z.number().int().min(0).max(LIMITS.items).optional().describe('Printed item count, e.g. "TOTAL NUMBER OF ITEMS = 17"'),
  })
  .strict()
  .describe("Figures as printed on the receipt. Used only for checks.");
requestSchemas.add(ReceiptFigures, { id: "ReceiptFigures" });

// Item fields without defaults: reused (all optional) by update_item, where a default would overwrite a stored value.
const itemFields = {
  name: z.string().trim().min(1).max(LIMITS.itemName).describe('Readable name, e.g. "Kirkland Signature Paneer 2"'),
  rawName: z.string().trim().max(LIMITS.itemName).describe('As printed, e.g. "KS PANEER"'),
  kind: z.enum(["item", "fee"]).describe("fee = an extra not on the receipt (membership, delivery tip)"),
  priceCents: cents("Line price before discounts"),
  discountCents: cents("Coupons for this line, as a positive number"),
  depositCents: cents("Bottle / CRV deposit for this line"),
  taxable: z.boolean(),
  note: z.string().trim().max(LIMITS.note),
};

export const ItemInput = z
  .object({
    ...itemFields,
    rawName: itemFields.rawName.optional(),
    kind: itemFields.kind.default("item"),
    discountCents: itemFields.discountCents.default(0),
    depositCents: itemFields.depositCents.default(0),
    taxable: itemFields.taxable.default(false),
    note: itemFields.note.optional(),
    shares: z.record(MemberRef, Weight).optional().describe("Member → weight. Leave out to use the split's defaultShares (on create) or everyone (add_item)."),
  })
  .strict()
  .refine((i) => i.discountCents <= i.priceCents, { message: "discountCents can't be more than priceCents", path: ["discountCents"] });
requestSchemas.add(ItemInput, { id: "ItemInput" });

export const CreateSplit = z
  .object({
    title: z.string().trim().min(1).max(LIMITS.title).describe('e.g. "Costco run"'),
    store: z.string().trim().max(LIMITS.title).optional(),
    date: z.iso.date().optional().describe("YYYY-MM-DD, as printed"),
    currency: z.string().regex(/^[A-Z]{3}$/).default("USD").describe("ISO 4217"),
    members: z
      .array(z.union([MemberName, z.object({ name: MemberName }).strict()]))
      .min(1)
      .max(LIMITS.members)
      .describe('Names or { "name": … } objects, in display order'),
    items: z.array(ItemInput).min(1).max(LIMITS.items).describe("Every line item, in receipt order"),
    tax: Tax.default({ mode: "none" }),
    defaultShares: z
      .enum(["none", "everyone"])
      .default("none")
      .describe('Who shares items that have no shares of their own. "none" (default): nobody until assigned, so nothing is assumed. "everyone": only when the user said everyone shares everything.'),
    receipt: ReceiptFigures.optional(),
    paidBy: MemberRef.optional().describe("Who paid"),
  })
  .strict();
requestSchemas.add(CreateSplit, { id: "CreateSplit" });

// ---------- patch operations ----------

export const ItemSelector = z
  .union([
    z.object({ ids: z.array(z.string().min(1)).min(1).max(LIMITS.items) }).strict(),
    z.object({ nameContains: z.string().trim().min(1).max(LIMITS.itemName) }).strict(),
    z.object({ all: z.literal(true) }).strict(),
  ])
  .describe("Exactly one of ids, nameContains (case-insensitive, matches name or rawName) or all. Matching nothing is an error.");
requestSchemas.add(ItemSelector, { id: "ItemSelector" });

const MemberList = z.array(MemberRef).min(1).max(LIMITS.members);

// [op name, fields, what it does] — the descriptions also feed llms.txt.
export const OP_DEFS = [
  [
    "set_members",
    {
      items: ItemSelector,
      only: MemberList.optional(),
      add: MemberList.optional(),
      remove: MemberList.optional(),
    },
    "Who shares the matched items. Exactly one of: only (listed members weight 1, everyone else 0), add (listed members weight 1 if at 0), remove (listed members 0).",
  ],
  ["set_shares", { items: ItemSelector, shares: z.record(MemberRef, Weight) }, "Replace the weights on the matched items; members not listed get 0. For uneven splits."],
  ["share_all", { items: ItemSelector }, "Every member gets weight 1 on the matched items (the All button)."],
  ["add_item", { item: ItemInput, after: z.string().min(1).optional() }, "Append an item, or insert it after the item with id `after`."],
  [
    "update_item",
    { id: z.string().min(1), fields: z.object(itemFields).partial().strict() },
    "Fix an item's name, rawName, kind, price, discount, deposit, taxable flag or note. Shares are changed with set_members / set_shares.",
  ],
  ["remove_item", { id: z.string().min(1) }, "Delete a line."],
  ["add_member", { name: MemberName }, "Add a person. They get weight 1 on fee items and 0 on everything else."],
  ["rename_member", { member: MemberRef, name: MemberName }, "Rename a person. Their id and shares stay."],
  ["remove_member", { member: MemberRef }, "Remove a person from every item; clears paidBy if it was them."],
  ["set_tax", { tax: Tax }, "Switch the tax mode or change the amount."],
  [
    "set_meta",
    {
      title: z.string().trim().min(1).max(LIMITS.title).optional(),
      store: z.string().trim().max(LIMITS.title).nullable().optional(),
      date: z.iso.date().nullable().optional(),
      currency: z.string().regex(/^[A-Z]{3}$/).optional(),
      paidBy: MemberRef.nullable().optional(),
      receipt: ReceiptFigures.nullable().optional(),
    },
    "Update header fields. null clears store, date, paidBy or receipt.",
  ],
  ["reset_shares", {}, "Every item goes back to all members at weight 1 (the Reset button)."],
  ["mark_finished", {}, "Mark the split finished (everyone has checked it). Edits are still allowed afterwards, and the timeline shows them as made after the finish. It can be marked finished again, but only after at least one change since the last finish."],
];

const opSchema = ([name, fields, description]) => {
  let s = z.object({ op: z.literal(name), ...fields }).strict().describe(description);
  if (name === "set_members")
    s = s.refine((o) => [o.only, o.add, o.remove].filter(Boolean).length === 1, { message: "Give exactly one of only, add or remove" });
  requestSchemas.add(s, { id: `Op_${name}` });
  return s;
};
export const Op = z.discriminatedUnion("op", OP_DEFS.map(opSchema));

export const PatchSplit = z
  .object({
    ifVersion: z.number().int().min(1).optional().describe("The version you last read. If it doesn't match the current version → 409."),
    ops: z.array(Op).min(1).max(LIMITS.ops).describe("Applied in order, all or nothing"),
  })
  .strict();
requestSchemas.add(PatchSplit, { id: "PatchSplit" });

// ---------- responses (documentation only; the server builds these) ----------

const Member = z.object({ id: z.string(), name: z.string(), color: z.string() });
const StoredItem = z.object({
  id: z.string(),
  name: z.string(),
  rawName: z.string().optional(),
  kind: z.enum(["item", "fee"]),
  priceCents: z.number().int(),
  discountCents: z.number().int(),
  depositCents: z.number().int(),
  taxable: z.boolean(),
  shares: z.record(z.string(), z.number().int()).describe("memberId → weight; a missing key means 0"),
  note: z.string().optional(),
});
export const Check = z.object({
  code: z.enum(["subtotal_mismatch", "tax_mismatch", "total_mismatch", "item_count_mismatch", "unassigned", "tax_no_taxable_items"]),
  level: z.enum(["ok", "warn"]),
  message: z.string().describe("Says what is off, by how much, and the likely cause"),
  expectedCents: z.number().int().optional(),
  actualCents: z.number().int().optional(),
});
responseSchemas.add(Check, { id: "Check" });
const Split = z.object({
  title: z.string(),
  store: z.string().optional(),
  date: z.string().optional(),
  currency: z.string(),
  members: z.array(Member),
  items: z.array(StoredItem),
  tax: z.unknown().describe("See Tax"),
  receipt: z.unknown().optional().describe("See ReceiptFigures"),
  paidBy: z.string().optional(),
  createdVia: z.enum(["mcp", "api", "web"]),
  finishedAt: z.string().optional().describe("When mark_finished was last applied (UTC)"),
  history: z
    .array(
      z.object({
        at: z.string().describe("UTC timestamp"),
        version: z.number().int(),
        via: z.enum(["mcp", "api", "web"]),
        changes: z.array(z.string()).describe('Readable lines, e.g. "Tomatoes: moved from Aditya to Chirag"'),
      }),
    )
    .describe("Edit timeline, oldest first (last 500 entries)"),
  version: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
responseSchemas.add(Split, { id: "Split" });
const Computed = z.object({
  items: z.array(z.object({ id: z.string(), taxCents: z.number().int(), totalCents: z.number().int(), perMember: z.record(z.string(), z.number()) })),
  members: z.array(z.object({ id: z.string(), owedCents: z.number().int(), itemCount: z.number().int() })),
  subtotalCents: z.number().int(),
  taxCents: z.number().int(),
  feesCents: z.number().int(),
  receiptTotalCents: z.number().int(),
  grandTotalCents: z.number().int(),
  unassignedCents: z.number().int(),
  settleUp: z.array(z.object({ from: z.string(), to: z.string(), cents: z.number().int() })),
  checks: z.array(Check),
});
responseSchemas.add(Computed, { id: "Computed" });
export const SplitView = z.object({
  id: z.string(),
  url: z.string().describe("Give this to the user"),
  version: z.number().int(),
  split: Split,
  computed: Computed,
  checks: z.array(Check),
});
responseSchemas.add(SplitView, { id: "SplitView" });
export const ErrorBody = z.object({
  error: z.object({
    code: z.enum(["invalid_request", "not_found", "version_conflict", "too_large", "bad_operation", "rate_limited", "server_error"]),
    message: z.string(),
    opIndex: z.number().int().optional(),
    details: z.unknown().optional(),
  }),
});
responseSchemas.add(ErrorBody, { id: "Error" });
