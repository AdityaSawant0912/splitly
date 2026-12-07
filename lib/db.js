import { MongoClient } from "mongodb";

// DB name comes from the URI path; tolerate a trailing slash (".../splitly/"), which the driver keeps.
export const receiptsCollection = (client) => client.db(client.options.dbName.replace(/\/+$/, "") || "splitly").collection("receipts");

// One client per process, kept on globalThis so dev hot reloads don't open a new pool each time.
// The driver connects lazily; a down DB fails individual requests (5 s), not the app.
export function getReceipts() {
  if (!process.env.MONGODB_URI) return null;
  globalThis.__splitlyMongo ??= new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  return receiptsCollection(globalThis.__splitlyMongo);
}
