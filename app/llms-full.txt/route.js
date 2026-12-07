import { llmsText } from "@/lib/llms";
import { openapiDocument } from "@/lib/openapi";
import { CORS } from "@/lib/http";

export const GET = () =>
  new Response(`${llmsText()}\n\n## OpenAPI document\n\n\`\`\`json\n${JSON.stringify(openapiDocument(), null, 2)}\n\`\`\`\n`, {
    headers: { ...CORS, "content-type": "text/plain; charset=utf-8" },
  });
