import type {
  AnalyzeImageInput, AnalyzeImageResult, ApiErrorResponse, ClaimReviewerRole, ClaimReviewListResponse,
  ClaimReviewAction, ClaimReviewResponse, ClaimStatusResponse, CreateClaimInput, CreateClaimResponse,
  CreateItemInput, ItemResponse, ItemsQuery, ItemListResponse, MatchInput, MatchResult,
  VerifyCheckResult, VerifyGenerateResult,
} from "@/types/api";
import type { AgentDraft, AgentTask, AgentTurnResult } from "@/types/agent";

export class CampusApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const headers = new Headers(options?.headers);
  if (options?.body) headers.set("Content-Type", "application/json");
  let response: Response;
  try {
    response = await fetch(`/api${path}`, { cache: "no-store", ...options, headers });
  } catch (error) {
    if (options?.signal?.aborted) throw error;
    throw new CampusApiError(0, "连接失败，请检查网络后重试。");
  }
  if (!response.ok) {
    const result: ApiErrorResponse | undefined = await response.json().catch(() => undefined);
    throw new CampusApiError(response.status, result?.error?.message || "服务暂时不可用，请稍后重试。");
  }
  return response.json() as Promise<T>;
}

export function getErrorMessage(error: unknown): string {
  return error instanceof CampusApiError ? error.message : "加载失败，请稍后重试。";
}

export function itemHref(id: string): string {
  return `/items/${encodeURIComponent(id)}`;
}

export function itemsQueryString(query: ItemsQuery): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) if (value) params.set(name, value);
  const search = params.toString();
  return search ? `?${search}` : "";
}

export const campusApi = {
  agentTurn(id: string, draft: AgentDraft, message: string) {
    return request<AgentTurnResult>("/agent", { method: "POST", body: JSON.stringify({ id, draft, message }) });
  },
  agentTask(id: string, signal?: AbortSignal) {
    return request<AgentTask>("/agent?task=" + encodeURIComponent(id), { signal });
  },
  items(query: ItemsQuery, signal?: AbortSignal) {
    return request<ItemListResponse>(`/items${itemsQueryString(query)}`, { signal });
  },
  item(id: string, signal?: AbortSignal) {
    return request<ItemResponse>(itemHref(id), { signal });
  },
  publish(input: CreateItemInput) {
    return request<ItemResponse>("/items", { method: "POST", body: JSON.stringify(input) });
  },
  analyzeImage(input: AnalyzeImageInput) {
    return request<AnalyzeImageResult>("/ai/analyze-image", { method: "POST", body: JSON.stringify(input) });
  },
  match(id: string, signal?: AbortSignal) {
    return request<MatchResult>("/ai/match", { method: "POST", body: JSON.stringify({ itemId: id }), signal });
  },
  searchMatches(input: Exclude<MatchInput, { itemId: string }>) {
    return request<MatchResult>("/ai/match", { method: "POST", body: JSON.stringify(input) });
  },
  questions(id: string) {
    return request<VerifyGenerateResult>("/ai/verify", {
      method: "POST", body: JSON.stringify({ action: "generate", itemId: id }),
    });
  },
  verify(id: string, answers: string[]) {
    return request<VerifyCheckResult>("/ai/verify", {
      method: "POST", body: JSON.stringify({ action: "check", itemId: id, answers }),
    });
  },
  claim(input: CreateClaimInput) {
    return request<CreateClaimResponse>("/claims", { method: "POST", body: JSON.stringify(input) });
  },
  claimStatus(id: string, signal?: AbortSignal) {
    return request<ClaimStatusResponse>(`/claims/${encodeURIComponent(id)}`, { signal });
  },
  claims(id: string, role: ClaimReviewerRole, signal?: AbortSignal) {
    return request<ClaimReviewListResponse>(`/claims?${new URLSearchParams({ itemId: id })}`, {
      headers: { "x-demo-role": role }, signal,
    });
  },
  reviewClaim(id: string, action: ClaimReviewAction, role: ClaimReviewerRole) {
    return request<ClaimReviewResponse>(`/claims/${encodeURIComponent(id)}`, {
      method: "PATCH", body: JSON.stringify({ action }), headers: { "x-demo-role": role },
    });
  },
};
