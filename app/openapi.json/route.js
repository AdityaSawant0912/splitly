import { openapiDocument } from "@/lib/openapi";
import { CORS } from "@/lib/http";

export const GET = () => Response.json(openapiDocument(), { headers: CORS });
