import type {
  AdminDiagnostics, AnalyzeImageInput, AnalyzeImageResult, ApiErrorResponse, DemoRole, HealthStatus,
  CreateItemInput, ItemResponse, ItemsQuery, ItemListResponse, MatchInput, MatchResult,
} from "@/types/api";
import type { AgentDraft, AgentHistoryEntry, AgentTask, AgentTurnResult } from "@/types/agent";
import type { BorrowRecord, CreateBikeInput, CreateViolationInput, CreateZombieInput, OwnerBikeProfile, ParkingViolation, ParkingZoneStat, PublicBikeProfile, SharedBike, ViolationAnalysisResult, ZombieBike, ZombieStage } from "@/types/bike";
import type { ClaimInput, ClaimProgress, FinderInput, MyCampus } from "@/types/claim";

export class CampusApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

async function request<T>(path: string, options?: RequestInit, retryable = false): Promise<T> {
  const headers = new Headers(options?.headers);
  if (options?.body) headers.set("Content-Type", "application/json");
  const method = (options?.method ?? "GET").toUpperCase();
  const canRetry = retryable || method === "GET";
  const maxAttempts = canRetry ? 3 : 1;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    let response: Response;
    try {
      response = await fetch(`/api${path}`, { cache: "no-store", ...options, headers });
    } catch (error) {
      if (options?.signal?.aborted) throw error;
      if (attempt < maxAttempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, 260 * (attempt + 1)));
        continue;
      }
      throw new CampusApiError(0, "连接失败，请检查网络后重试。");
    }
    if (canRetry && attempt < maxAttempts - 1 && [502, 503, 504].includes(response.status)) {
      await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)));
      continue;
    }
    if (!response.ok) {
      const result: ApiErrorResponse | undefined = await response.json().catch(() => undefined);
      throw new CampusApiError(response.status, result?.error?.message || "服务暂时不可用，请稍后重试。");
    }
    return response.json() as Promise<T>;
  }
  throw new CampusApiError(0, "连接失败，请检查网络后重试。");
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

let session: Promise<unknown> | undefined;

async function personal<T>(path: string, role: DemoRole, options?: RequestInit, retried = false): Promise<T> {
  session ??= request("/session", { method: "POST" }, true).catch(error => {
    session = undefined;
    throw error;
  });
  const established = session;
  await established;
  try {
    return await request<T>(path, { ...options, headers: { "x-demo-role": role } });
  } catch (error) {
    if (!retried && error instanceof CampusApiError && error.status === 401) {
      if (session === established) session = undefined;
      return personal<T>(path, role, options, true);
    }
    throw error;
  }
}

export const campusApi = {
  agentTurn(id: string, draft: AgentDraft, message?: string, imageBase64?: string, history?: AgentHistoryEntry[]) {
    return personal<AgentTurnResult>("/agent", "loser", {
      method: "POST",
      body: JSON.stringify({ id, draft, message: message || undefined, imageBase64, history }),
    });
  },
  agentTask(id: string, signal?: AbortSignal) {
    return personal<AgentTask>("/agent?task=" + encodeURIComponent(id), "loser", { signal });
  },
  items(query: ItemsQuery, signal?: AbortSignal) {
    return request<ItemListResponse>(`/items${itemsQueryString(query)}`, { signal });
  },
  item(id: string, signal?: AbortSignal) {
    return request<ItemResponse>(itemHref(id), { signal });
  },
  publish(input: CreateItemInput, role: DemoRole) {
    return personal<ItemResponse>("/items", role, { method: "POST", body: JSON.stringify(input) });
  },
  updateFinderContact(id: string, contactInfo: string) {
    return personal<ItemResponse>(itemHref(id), "finder", { method: "PATCH", body: JSON.stringify({ contactInfo }) });
  },
  resolveLostItem(id: string, role: DemoRole) {
    return personal<ItemResponse>(itemHref(id), role, { method: "PATCH", body: JSON.stringify({ status: "resolved" }) });
  },
  deleteItem(id: string, role: DemoRole) {
    return personal<{ deleted: true; itemId: string }>(itemHref(id), role, { method: "DELETE" });
  },
  analyzeImage(input: AnalyzeImageInput) {
    return request<AnalyzeImageResult>("/ai/analyze-image", { method: "POST", body: JSON.stringify(input) });
  },
  match(id: string, signal?: AbortSignal) {
    return request<MatchResult>("/ai/match", { method: "POST", body: JSON.stringify({ itemId: id }), signal }, true);
  },
  searchMatches(input: Exclude<MatchInput, { itemId: string }>) {
    return request<MatchResult>("/ai/match", { method: "POST", body: JSON.stringify(input) }, true);
  },
  claim(input: ClaimInput) {
    return personal<ClaimProgress>("/claims", "loser", { method: "POST", body: JSON.stringify(input) });
  },
  claimStatus(itemId: string, signal?: AbortSignal) {
    return personal<ClaimProgress>(`/claims?${new URLSearchParams({ itemId })}`, "loser", { signal });
  },
  reviewClaim(id: string, input: FinderInput) {
    return personal<ItemResponse>(`/claims/${encodeURIComponent(id)}`, "finder", {
      method: "PATCH", body: JSON.stringify(input),
    });
  },
  me(role: DemoRole, signal?: AbortSignal) {
    return personal<MyCampus>("/me", role, { signal });
  },
  health(signal?: AbortSignal) {
    return request<HealthStatus>("/health", { signal });
  },
  diagnostics(signal?: AbortSignal) {
    return personal<AdminDiagnostics>("/admin/diagnostics", "admin", { signal });
  },
  bikes(role: DemoRole, signal?: AbortSignal) {
    return personal<{ bikes: OwnerBikeProfile[] }>("/bikes", role, { signal });
  },
  createBike(input: CreateBikeInput, role: DemoRole) {
    return personal<{ bike: OwnerBikeProfile }>("/bikes", role, { method: "POST", body: JSON.stringify(input) });
  },
  deleteBike(id: string, role: DemoRole) {
    return personal<{ deleted: true; bikeId: string }>(`/bikes/${encodeURIComponent(id)}`, role, { method: "DELETE" });
  },
  publicBike(id: string, signal?: AbortSignal) {
    return request<{ bike: PublicBikeProfile }>(`/bikes/${encodeURIComponent(id)}`, { signal });
  },
  sendBikeMessage(id: string, content: string, kind: "move_request" | "reminder" = "move_request") {
    return request<{ ok: true }>(`/bikes/${encodeURIComponent(id)}/messages`, {
      method: "POST",
      body: JSON.stringify({ content, kind }),
    });
  },
  handleBikeMessage(id: string, messageId: string, role: DemoRole) {
    return personal<{ ok: true }>(`/bikes/${encodeURIComponent(id)}/messages`, role, {
      method: "PATCH",
      body: JSON.stringify({ messageId }),
    });
  },
  violations(signal?: AbortSignal) {
    return request<{ violations: ParkingViolation[] }>("/violations", { signal });
  },
  createViolation(input: CreateViolationInput, role: DemoRole) {
    return personal<{ violation: ParkingViolation }>("/violations", role, { method: "POST", body: JSON.stringify(input) });
  },
  updateViolation(id: string, payload: { action: "notify" | "resolve"; linkedBikeId?: string; resolutionNote?: string }) {
    return personal<{ violation: ParkingViolation }>(`/violations/${encodeURIComponent(id)}`, "admin", {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },
  resolveViolation(id: string) {
    return personal<{ violation: ParkingViolation }>(`/violations/${encodeURIComponent(id)}`, "admin", {
      method: "PATCH",
      body: JSON.stringify({ action: "resolve" }),
    });
  },
  analyzeViolation(input: { description?: string; imageBase64?: string }) {
    return request<ViolationAnalysisResult>("/ai/analyze-image", {
      method: "POST",
      body: JSON.stringify({ mode: "violation", ...input }),
    });
  },
  zombies(signal?: AbortSignal) {
    return request<{ zombies: ZombieBike[] }>("/zombies", { signal });
  },
  createZombie(input: CreateZombieInput, role: DemoRole) {
    return personal<{ zombie: ZombieBike }>("/zombies", role, { method: "POST", body: JSON.stringify(input) });
  },
  updateZombie(id: string, stage: ZombieStage) {
    return personal<{ zombie: ZombieBike }>(`/zombies/${encodeURIComponent(id)}`, "admin", {
      method: "PATCH",
      body: JSON.stringify({ stage }),
    });
  },
  parkingZones(signal?: AbortSignal) {
    return request<{ zones: ParkingZoneStat[] }>("/parking-zones", { signal });
  },
  borrowList(role: DemoRole, signal?: AbortSignal) {
    return personal<{ bikes: SharedBike[]; records: BorrowRecord[] }>("/borrow", role, { signal });
  },
  borrowBike(bikeId: string, role: DemoRole) {
    return personal<{ record: BorrowRecord }>("/borrow", role, { method: "POST", body: JSON.stringify({ bikeId }) });
  },
  returnBike(recordId: string, toZoneId: string, role: DemoRole) {
    return personal<{ record: BorrowRecord }>(`/borrow/${encodeURIComponent(recordId)}`, role, {
      method: "POST",
      body: JSON.stringify({ toZoneId }),
    });
  },
};
