import { hasEmbedding } from "@/lib/ai/embedding-vector.mjs";
import { readDatabase, storageMode } from "@/lib/db/store";
import { ensureJobWorkerStarted } from "@/lib/domain/jobs";
import type { HealthStatus } from "@/types/api";
import { json, respond } from "../_http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request): Promise<Response> {
  return respond(async () => {
    ensureJobWorkerStarted();
    const { items } = await readDatabase();
    return json<HealthStatus>({
      ok: true,
      itemsCount: items.length,
      embeddedCount: items.filter(({ embedding }) => hasEmbedding(embedding)).length,
      openCount: items.filter(({ item }) => item.status === "open").length,
      resolvedCount: items.filter(({ item }) => item.status === "resolved").length,
      zhipuConfigured: Boolean(process.env.ZHIPU_API_KEY?.trim()),
      dashscopeConfigured: Boolean(process.env.DASHSCOPE_API_KEY?.trim()),
      resetEnabled: Boolean(process.env.CAMPUS_RESET_TOKEN?.trim()),
      storageMode: storageMode(),
    });
  }, request);
}
