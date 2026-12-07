import { MongoClient } from "mongodb";

// DB name comes from the URI path; tolerate a trailing slash (".../splitly/"), which the driver keeps.
const dbOf = (client) => client.db(client.options.dbName.replace(/\/+$/, "") || "splitly");

// One client per process, kept on globalThis so dev hot reloads don't open a new pool each time.
// The driver connects lazily; a down DB fails individual requests (5 s), not the app.
// Indexes are created once per process; createIndex is idempotent.
export async function getDb() {
  if (!process.env.MONGODB_URI) return null;
  globalThis.__splitlyMongo ??= new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  const db = dbOf(globalThis.__splitlyMongo);
  const splits = db.collection("splits");
  const ratelimits = db.collection("ratelimits");
  globalThis.__splitlyIndexes ??= Promise.all([
    splits.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    ratelimits.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
  ]).catch((err) => {
    globalThis.__splitlyIndexes = undefined; // retry on the next request
    throw err;
  });
  await globalThis.__splitlyIndexes;
  return { splits, ratelimits };
}
