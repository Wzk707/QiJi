import { isIP } from "node:net";
import { demoSession } from "./_session";
import { json, respond } from "./_http";

const windowMs = 60_000;
const sessionLimit = 45;
const ipLimit = 180; // Allow multiple demo browsers behind the same campus gateway.
const maxBuckets = 8_192;
const shared = globalThis as typeof globalThis & {
  campusAiLimits?: { hits: Map<string, number[]>; nextSweep: number };
};
const state = shared.campusAiLimits ??= { hits: new Map<string, number[]>(), nextSweep: 0 };

function clientIp(request: Request) {
  // The production app listens on loopback behind one Apache proxy. Use its appended hop.
  const chain = request.headers.get("x-forwarded-for") ?? "";
  const last = chain.slice(chain.lastIndexOf(",") + 1).trim();
  if (isIP(last) === 6 && !last.includes("%")) return new URL(`http://[${last}]`).hostname;
  return isIP(last) === 4 ? last : "local";
}

function retryAfter(request: Request, session?: string): number {
  const now = Date.now();
  const cutoff = now - windowMs;
  if (now >= state.nextSweep) {
    for (const [key, hits] of state.hits) {
      if (hits[hits.length - 1] <= cutoff) state.hits.delete(key);
    }
    state.nextSweep = now + windowMs;
  }

  const group = request.method === "GET" ? "poll" : "ai";
  const ip = clientIp(request);
  const quotas: [string, number][] = [
    [`${group}:ip:${ip}`, ipLimit],
    [session ? `${group}:session:${session}` : `${group}:anonymous:${ip}`, sessionLimit],
  ];
  const accepted: [string, number[]][] = [];
  let wait = 0;
  for (const [key, limit] of quotas) {
    const hits = (state.hits.get(key) ?? []).filter(time => time > cutoff);
    if (hits.length >= limit) wait = Math.max(wait, hits[0] + windowMs - now);
    accepted.push([key, hits]);
  }
  if (wait) return Math.ceil(wait / 1000);
  if (state.hits.size + accepted.filter(([key]) => !state.hits.has(key)).length > maxBuckets) {
    return Math.max(1, Math.ceil((state.nextSweep - now) / 1000));
  }
  for (const [key, hits] of accepted) {
    hits.push(now);
    state.hits.set(key, hits);
  }
  return 0;
}

export function rateLimited(request: Request, handle: () => Promise<Response>) {
  return respond(async () => {
    const seconds = retryAfter(request, await demoSession());
    if (!seconds) return handle();
    const response = json({ error: { code: "rate_limited", message: `操作有点频繁，请在 ${seconds} 秒后再试。` } }, 429);
    response.headers.set("Retry-After", String(seconds));
    return response;
  });
}
