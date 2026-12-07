import { createHmac } from "node:crypto";
import { RATE_LIMITS } from "./config.js";

const HOUR = 3600_000;

// Fixed one-hour windows per IP and bucket, counted in Mongo. The IP is stored only as an HMAC
// (keyed by a server secret, so it can't be reversed by hashing every IPv4 address) and expires with the window.
// -> null when allowed, or seconds until the window resets.
export async function rateLimit(ratelimits, ip, bucket, now = Date.now()) {
  if (!ratelimits) return null;
  const secret = process.env.RATE_LIMIT_SECRET || process.env.MONGODB_URI || "splitly";
  const key = createHmac("sha256", secret).update(ip).digest("base64url").slice(0, 22);
  const window = Math.floor(now / HOUR);
  const resetAt = (window + 1) * HOUR;
  const doc = await ratelimits.findOneAndUpdate(
    { _id: `${bucket}:${key}:${window}` },
    { $inc: { n: 1 }, $setOnInsert: { expiresAt: new Date(resetAt) } },
    { upsert: true, returnDocument: "after" },
  );
  return doc.n > RATE_LIMITS[bucket] ? Math.ceil((resetAt - now) / 1000) : null;
}
