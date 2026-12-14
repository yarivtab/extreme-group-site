import {
  closeCoretadoJob,
  parseCoretadoPayload,
  upsertCoretadoJob,
  verifyCoretadoSignature,
} from "../../../../lib/coretado-jobs";

/**
 * Coretado pushes approved, anonymized public job versions here.
 * See lib/coretado-jobs.ts for the signature contract.
 */
export async function POST(request: Request) {
  const rawBody = await request.text();
  if (rawBody.length > 64_000) return Response.json({ ok: false, error: "Payload too large" }, { status: 413 });

  const auth = await verifyCoretadoSignature(request, rawBody);
  if (!auth.ok) return Response.json({ ok: false, error: auth.error }, { status: auth.status });

  let payload;
  try {
    payload = parseCoretadoPayload(JSON.parse(rawBody));
  } catch (error) {
    return Response.json({ ok: false, error: error instanceof Error ? error.message : "Invalid payload" }, { status: 422 });
  }

  if (payload.action === "close") {
    const result = await closeCoretadoJob(payload.publicId, payload.closedAt);
    return Response.json({ ok: true, action: "close", publicId: payload.publicId, ...result });
  }

  const { slug } = await upsertCoretadoJob(payload.job);
  return Response.json({ ok: true, action: "upsert", publicId: payload.job.publicId, slug, path: `/jobs/${slug}` });
}
