// Tiny static server for local dev (ES modules don't load from file://). Usage: npm start
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";

const root = process.cwd();
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
const port = process.env.PORT || 5173;

createServer(async (req, res) => {
  let path;
  try {
    path = normalize(join(root, decodeURIComponent(new URL(req.url, "http://x").pathname)));
  } catch {
    return res.writeHead(400).end("Bad request");
  }
  if (path !== root && !path.startsWith(root + sep)) return res.writeHead(403).end();
  const file = path.endsWith(sep) || path === root ? join(path, "index.html") : path;
  try {
    const body = await readFile(file);
    res.writeHead(200, { "content-type": types[extname(file)] || "application/octet-stream" }).end(body);
  } catch {
    res.writeHead(404).end("Not found");
  }
}).listen(port, () => console.log(`http://localhost:${port}`));
