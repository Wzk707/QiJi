import "server-only";
import { buildAmapUpstreamUrl, forwardToAmap } from "@/lib/server/amap-proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const securityCode = process.env.AMAP_SECURITY_CODE?.trim();
  if (!securityCode) {
    return Response.json(
      { error: "AMAP_SECURITY_CODE is not configured on the server." },
      { status: 503 },
    );
  }

  const incoming = new URL(request.url);
  const target = buildAmapUpstreamUrl(path ?? [], incoming.searchParams);
  if (!target) {
    return Response.json(
      { error: "Invalid AMap proxy path." },
      { status: 400 },
    );
  }

  try {
    return await forwardToAmap(target);
  } catch {
    return Response.json(
      { error: "Upstream AMap service request failed." },
      { status: 502 },
    );
  }
}
