import type { ApiErrorResponse } from "@/types/api";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export function json<T>(body: T, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function respond(handler: () => Promise<Response>): Promise<Response> {
  try {
    return await handler();
  } catch (error) {
    if (error instanceof ApiError) {
      return json<ApiErrorResponse>({ error: { code: error.code, message: error.message } }, error.status);
    }
    console.error("[campus] Request failed:", error instanceof Error ? error.name : "UnknownError");
    return json<ApiErrorResponse>({
      error: { code: "temporarily_unavailable", message: "服务暂时不可用，请稍后重试。" },
    }, 503);
  }
}
