// The product name and public URL live here only.
export const APP_NAME = "Splitly";
// Set APP_URL on the host; without it, production builds assume the live domain.
export const APP_URL = (process.env.APP_URL || (process.env.NODE_ENV === "production" ? "https://splitly.adityasawant.dev" : "http://localhost:3000")).replace(
  /\/+$/,
  "",
);
export const MCP_URL = `${APP_URL}/api/mcp`;
export const HOST = APP_URL.replace(/^https?:\/\//, "");
export const SAMPLE_PROMPT =
  "Split this receipt with Splitly between Aditya, Chirag and Arya. Aditya paid. Everyone shares everything except the Red Bull, which is Arya's.";
export const REPO_URL = "https://github.com/AdityaSawant0912/splitly";

export const LIMITS = {
  bodyBytes: 64 * 1024,
  items: 200,
  members: 20,
  title: 80,
  itemName: 120,
  memberName: 40,
  note: 300,
  priceCents: 10_000_000,
  weight: 99,
  ops: 100,
};
export const RETENTION_DAYS = 180;
export const RATE_LIMITS = { create: 30, patch: 600, read: 1200, poll: 7200 }; // per IP per hour; poll = reads with sinceVersion
