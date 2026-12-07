// /openapi.json, built from the Zod schemas in schema.js so the docs can't drift from validation.
import { z } from "zod";
import { APP_NAME, APP_URL, LIMITS, RATE_LIMITS } from "./config.js";
import { requestSchemas, responseSchemas } from "./schema.js";

const components = (registry, io) => {
  const { schemas } = z.toJSONSchema(registry, { io, target: "draft-2020-12", uri: (id) => `#/components/schemas/${id}` });
  for (const s of Object.values(schemas)) {
    delete s.$schema;
    delete s.$id;
  }
  return schemas;
};

const ref = (id) => ({ $ref: `#/components/schemas/${id}` });
const json = (id) => ({ "application/json": { schema: ref(id) } });
const err = (description) => ({ description, content: json("Error") });
const idParam = { name: "id", in: "path", required: true, description: "The split id from the url", schema: { type: "string", pattern: "^[A-Za-z0-9_-]{16}$" } };
const errors = {
  404: err("No split with that id"),
  429: err("Rate limited; see the Retry-After header"),
};

export function openapiDocument() {
  return {
    openapi: "3.1.0",
    info: {
      title: `${APP_NAME} API`,
      version: "1.0.0",
      description: [
        "Split a shared receipt between people, exact to the cent. Agents: read /llms.txt first.",
        "All money is integer cents. No auth: the split id is the key, so anyone with the url can read and edit.",
        `Limits: ${LIMITS.bodyBytes / 1024} KB body, ${LIMITS.items} items, ${LIMITS.members} members. Per IP per hour: ${RATE_LIMITS.create} creates, ${RATE_LIMITS.patch} patches, ${RATE_LIMITS.read} reads.`,
      ].join("\n\n"),
    },
    servers: [{ url: APP_URL }],
    paths: {
      "/api/splits": {
        post: {
          operationId: "createSplit",
          summary: "Create a split from a parsed receipt",
          description: "Returns the url to give the user, the id for later edits, and checks comparing your items to the printed receipt figures.",
          requestBody: { required: true, content: json("CreateSplit") },
          responses: {
            201: { description: "Created", content: json("SplitView") },
            400: err("Body doesn't match the schema, or paidBy / shares name an unknown member"),
            413: err("Body or lists too large"),
            429: errors[429],
          },
        },
      },
      "/api/splits/{id}": {
        get: {
          operationId: "getSplit",
          summary: "Read a split: items, shares, per-person totals and checks",
          parameters: [
            idParam,
            { name: "sinceVersion", in: "query", required: false, description: "Returns 304 with no body if the split is still at this version", schema: { type: "integer" } },
          ],
          responses: { 200: { description: "The split", content: json("SplitView") }, 304: { description: "Unchanged since sinceVersion" }, ...errors },
        },
        patch: {
          operationId: "patchSplit",
          summary: "Change a split with named operations, applied in order, all or nothing",
          parameters: [idParam],
          requestBody: { required: true, content: json("PatchSplit") },
          responses: {
            200: { description: "The updated split", content: json("SplitView") },
            400: err("Body doesn't match the schema; opIndex points at the bad op"),
            409: err("ifVersion doesn't match the split's current version; details has expectedVersion and currentVersion. Read again and redo the change."),
            413: err("The result would exceed the item or member limit"),
            422: err("An op can't apply (unknown member or item, nothing matched); opIndex says which. Nothing was saved."),
            ...errors,
          },
        },
      },
      "/api/splits/{id}/summary": {
        get: {
          operationId: "getSplitSummary",
          summary: "Plain-text summary of who owes whom, ready to paste into a group chat",
          parameters: [idParam],
          responses: { 200: { description: "Summary", content: { "text/plain": { schema: { type: "string" } } } }, ...errors },
        },
      },
    },
    // Requests are documented as accepted (defaults optional), responses as returned.
    components: { schemas: { ...components(requestSchemas, "input"), ...components(responseSchemas, "output") } },
  };
}
