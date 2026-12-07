import { getReceipt, putReceipt, readLimited } from "@/lib/receiptApi";
import { getReceipts } from "@/lib/db";

const reply = ({ status, body }) => (body ? Response.json(body, { status }) : new Response(null, { status }));

async function run(fn) {
  try {
    return reply(await fn());
  } catch (err) {
    console.error(err);
    return Response.json({ error: "Server error" }, { status: 500 });
  }
}

export async function GET(_request, { params }) {
  const { id } = await params;
  return run(() => getReceipt(getReceipts(), id));
}

export async function PUT(request, { params }) {
  const { id } = await params;
  return run(async () => putReceipt(getReceipts(), id, await readLimited(request)));
}
