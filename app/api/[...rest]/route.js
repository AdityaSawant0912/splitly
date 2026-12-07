import { CORS } from "@/lib/http";

// Unknown API paths stay machine-readable instead of redirecting to the home page.
const notFound = () =>
  Response.json({ error: { code: "not_found", message: "No such endpoint. See /openapi.json or /llms.txt." } }, { status: 404, headers: CORS });
export const GET = notFound;
export const POST = notFound;
export const PATCH = notFound;
export const PUT = notFound;
export const DELETE = notFound;
