import { llmsText } from "@/lib/llms";
import { CORS } from "@/lib/http";

export const GET = () => new Response(llmsText(), { headers: { ...CORS, "content-type": "text/plain; charset=utf-8" } });
