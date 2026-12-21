import { randomUUID } from "node:crypto";
import type { ApiErrorResponse } from "@/types/api";
import { recordHttp } from "@/lib/domain/telemetry";

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{6,64}$/;

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export interface RequestContext {
  requestId: string;
}

export function getRequestId(request?: Request): string {
  const inbound = request?.headers.get("x-request-id")?.trim();
  return inbound && REQUEST_ID_PATTERN.test(inbound) ? inbound : randomUUID();
}

export function json<T>(body: T, status = 200, extraHeaders?: Record<string, string>): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...extraHeaders },
  });
}

function withRequestId(response: Response, requestId: string): Response {
  const headers = new Headers(response.headers);
  headers.set("X-Request-Id", requestId);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export async function respond(
  handler: (context: RequestContext) => Promise<Response>,
  request?: Request,
): Promise<Response> {
  const requestId = getRequestId(request);
  const startedAt = Date.now();
  try {
    const response = await handler({ requestId });
    recordHttp(response.status, Date.now() - startedAt);
    return withRequestId(response, requestId);
  } catch (error) {
    const durationMs = Date.now() - startedAt;
    if (error instanceof ApiError) {
      recordHttp(error.status, durationMs);
      return withRequestId(
        json<ApiErrorResponse>({ error: { code: error.code, message: error.message, requestId } }, error.status),
        requestId,
      );
    }
    recordHttp(503, durationMs);
    console.error(JSON.stringify({
      ts: new Date().toISOString(),
      level: "error",
      event: "api_unhandled_error",
      requestId,
      errorName: error instanceof Error ? error.name : "UnknownError",
      durationMs,
    }));
    return withRequestId(
      json<ApiErrorResponse>({
        error: { code: "temporarily_unavailable", message: "服务暂时不可用，请稍后重试。", requestId },
      }, 503),
      requestId,
    );
  }
}
