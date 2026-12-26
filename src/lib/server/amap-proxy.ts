import "server-only";

const AMAP_ORIGIN = "https://restapi.amap.com";
const PROXY_TIMEOUT_MS = 8_000;

export function buildAmapUpstreamUrl(pathSegments: string[], incomingSearchParams: URLSearchParams): URL | null {
  if (!pathSegments.length) return null;

  for (const segment of pathSegments) {
    if (!segment || segment === "." || segment === ".." || segment.includes("\\") || segment.includes("://")) {
      return null;
    }
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(segment)) {
      return null;
    }
  }

  const safePath = pathSegments.map((s) => encodeURIComponent(s)).join("/");
  const target = new URL(`/${safePath}`, AMAP_ORIGIN);

  // Strict origin guard: never act as an open proxy.
  if (target.origin !== AMAP_ORIGIN) {
    return null;
  }

  incomingSearchParams.forEach((value, key) => {
    // Always discard any client-supplied security code; inject strictly from server env.
    if (key.toLowerCase() === "jscode") return;
    target.searchParams.append(key, value);
  });

  const securityCode = process.env.AMAP_SECURITY_CODE?.trim();
  if (!securityCode) {
    return null;
  }
  target.searchParams.set("jscode", securityCode);

  return target;
}

export async function forwardToAmap(target: URL): Promise<Response> {
  const upstream = await fetch(target, {
    method: "GET",
    headers: { Accept: "application/json, text/plain, */*" },
    redirect: "manual",
    signal: AbortSignal.timeout(PROXY_TIMEOUT_MS),
  });

  // Do not follow redirects to unknown hosts and do not leak internal headers.
  const headers = new Headers();
  const contentType = upstream.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);
  headers.set("cache-control", "no-store");
  headers.set("x-content-type-options", "nosniff");

  return new Response(upstream.body, {
    status: upstream.status,
    headers,
  });
}
