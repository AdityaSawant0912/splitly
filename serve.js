// Static files + shared-receipt API. Usage: npm start (reads .env if present)
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, resolve, sep } from "node:path";

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
const ID = /^[A-Za-z0-9_-]{22,64}$/;
const MAX_BODY = 256 * 1024;

const isState = (s) => s && typeof s === "object" && Array.isArray(s.receipt?.people) && Array.isArray(s.receipt?.items);

async function readBody(req) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BODY) return null;
    chunks.push(c);
  }
  return Buffer.concat(chunks).toString("utf8");
}

// DB name comes from the URI path; tolerate a trailing slash (".../splitly/"), which the driver keeps.
export const receiptsCollection = (client) => client.db(client.options.dbName.replace(/\/+$/, "") || "splitly").collection("receipts");

// receipts: a MongoDB collection (or anything with findOne/updateOne), null when no DB is configured.
export function handler({ receipts, root: rootDir }) {
  const root = resolve(rootDir);
  const json = (res, code, body) => res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify(body));

  async function api(req, res, id) {
    if (!ID.test(id)) return json(res, 400, { error: "Bad id" });
    if (!receipts) return json(res, 503, { error: "No database configured" });
    if (req.method === "GET") {
      const doc = await receipts.findOne({ _id: id });
      return doc ? json(res, 200, { data: JSON.parse(doc.data), updatedAt: doc.updatedAt }) : json(res, 404, { error: "Not found" });
    }
    if (req.method === "PUT") {
      const body = await readBody(req);
      if (body == null) return json(res, 413, { error: "Too large" });
      let state;
      try {
        state = JSON.parse(body);
      } catch {}
      if (!isState(state)) return json(res, 400, { error: "Bad receipt" });
      // Stored as a string: no Mongo operators or odd keys from the client ever reach the query layer.
      await receipts.updateOne({ _id: id }, { $set: { data: JSON.stringify(state), updatedAt: new Date() } }, { upsert: true });
      return res.writeHead(204).end();
    }
    res.writeHead(405, { allow: "GET, PUT" }).end();
  }

  async function file(req, res, pathname) {
    const path = normalize(join(root, pathname));
    if (path !== root && !path.startsWith(root + sep)) return res.writeHead(403).end();
    const target = path.endsWith(sep) || path === root ? join(path, "index.html") : path;
    try {
      const body = await readFile(target);
      res.writeHead(200, { "content-type": types[extname(target)] || "application/octet-stream" }).end(body);
    } catch {
      res.writeHead(404).end("Not found");
    }
  }

  return async (req, res) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, "http://x").pathname);
    } catch {
      return res.writeHead(400).end("Bad request");
    }
    try {
      const m = pathname.match(/^\/api\/receipts\/([^/]+)$/);
      if (m) return await api(req, res, m[1]);
      if (pathname.startsWith("/api/")) return json(res, 404, { error: "Not found" });
      if (pathname.split("/").some((part) => part.startsWith("."))) return res.writeHead(404).end("Not found"); // .env, .git
      if (pathname.startsWith("/node_modules/")) return res.writeHead(404).end("Not found");
      return await file(req, res, pathname);
    } catch (err) {
      console.error(err);
      if (!res.headersSent) json(res, 500, { error: "Server error" });
    }
  };
}

if (import.meta.main) {
  let receipts = null;
  if (process.env.MONGODB_URI) {
    const { MongoClient } = await import("mongodb");
    // Fail fast per request, and don't take the static app down if the DB is unreachable at boot:
    // the driver connects lazily and retries on each operation.
    const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
    receipts = receiptsCollection(client);
    client.connect().then(
      () => console.log(`MongoDB connected (db: ${receipts.dbName})`),
      (err) => console.error(`MongoDB unreachable, sharing will fail until it is: ${err.code || err.message}`),
    );
  } else console.log("No MONGODB_URI: sharing disabled, local-only");
  const port = process.env.PORT || 5173;
  createServer(handler({ receipts, root: process.cwd() })).listen(port, () => console.log(`http://localhost:${port}`));
}
