import type { Operations, HistoryPage } from "@/types/operations";
import type {
  AdminDiagnostics, AnalyzeImageInput, AnalyzeImageResult, ApiErrorResponse, DemoRole, HealthStatus,
  CreateItemInput, ItemResponse, ItemsQuery, ItemListResponse, MatchInput, MatchResult,
} from "@/types/api";
import type { AgentDraft, AgentHistoryEntry, AgentTask, AgentTurnResult } from "@/types/agent";
import type { CreateBikeInput, CreateViolationInput, CreateZombieInput, OwnerBikeProfile, ParkingZoneStat, PublicBikeProfile, PublicViolation, PublicZombie, ViolationAnalysisResult, ZombieStage } from "@/types/bike";
import type { ClaimInput, ClaimProgress, FinderInput } from "@/types/claim";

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
  bikeHistory: (params:URLSearchParams,signal:AbortSignal) =>
    personal<HistoryPage>("/admin/operations?"+params.toString(),"admin",{signal}),
  operations: (signal: AbortSignal) => personal<Operations>("/admin/operations","admin",{signal}),
  dispatchPatrol: (payload: {action: "claim" | "release" | "finish";ids:string[];batch?:string;note?:string}) =>
    personal<{batch:string; count:number}>("/admin/operations","admin",{method:"POST",body:JSON.stringify(payload)}),
  publishRelocation(batch: import("@/types/relocation").Batch & {before:string[];after:string[];ticketIds?:string[]}) {
    return personal<import("@/types/relocation").Relocation>("/relocations","admin",{method:"POST",body:JSON.stringify(batch)});
  },
  changeBatch(input:{id:string;revision:string;action:"correct"|"withdraw"|"end";destination:string;reason:string;count:number}){
    return personal<import("@/types/relocation").Relocation>("/relocations","admin",{method:"PATCH",body:JSON.stringify(input)});
  },
  searchRelocation(image:string) {
    return personal<{results:(import("@/types/relocation").Relocation & {score:number;index:number})[];online:boolean;indexed:number;total:number}>("/relocations/search","loser",{method:"POST",body:JSON.stringify({image})});
  },
  service(message: string, role: DemoRole, filters?:import("@/types/service").ServiceReply["filters"]) {
    return personal<import("@/types/service").ServiceReply>("/agent/service", role, {
      method: "POST", body: JSON.stringify({message,filters}),
    });
  },
  duplicates(signal: AbortSignal) {
    return personal<{pairs: import("@/types/service").Pair[]}>("/violations/duplicates", "admin", {signal});
  },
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
  reviewClaim(id: string, input: FinderInput, role: DemoRole = "loser") {
    return personal<ItemResponse>(`/claims/${encodeURIComponent(id)}`, role, {
      method: "PATCH", body: JSON.stringify(input),
    });
  },
  me(role: DemoRole, signal?: AbortSignal) {
    return personal<{bikeCount:number;reportCount:number;pendingMoves:number;alerts:import("@/types/service").ServiceRow[]}>("/me", role, { signal });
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
    return request<{ violations: PublicViolation[] }>("/violations", { signal });
  },
  createViolation(input: CreateViolationInput, role: DemoRole) {
    return personal<{ violation: PublicViolation }>("/violations", role, { method: "POST", body: JSON.stringify(input) });
  },
  updateViolation(id: string, payload: { action: "notify" | "resolve" | "merge" | "separate"; duplicateId?: string; linkedBikeId?: string; resolutionNote?: string }) {
    return personal<{ violation: PublicViolation }>(`/violations/${encodeURIComponent(id)}`, "admin", {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },
  resolveViolation(id: string) {
    return personal<{ violation: PublicViolation }>(`/violations/${encodeURIComponent(id)}`, "admin", {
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
  myReports(signal:AbortSignal) {
    return personal<{ violations:PublicViolation[] }>("/violations?scope=mine","loser",{signal});
  },
  reviewedZombies(role:DemoRole,signal:AbortSignal) {
    return personal<{ zombies:(PublicZombie & {early?:{reason:string;at:string;staff:string}})[] }>(
      "/zombies?scope="+(role==="admin"?"admin":"student"),role,{signal});
  },
  zombies(signal?: AbortSignal) {
    return request<{ zombies: PublicZombie[] }>("/zombies", { signal });
  },
  createZombie(input: CreateZombieInput, role: DemoRole) {
    return personal<{ zombie: PublicZombie }>("/zombies", role, { method: "POST", body: JSON.stringify(input) });
  },
  updateZombie(id: string, stage: ZombieStage,reason?:string) {
    return personal<{ zombie: PublicZombie }>(`/zombies/${encodeURIComponent(id)}`, "admin", {
      method: "PATCH",
      body: JSON.stringify({ stage,reason }),
    });
  },
  parkingZones(signal?: AbortSignal) {
    return request<{ zones: ParkingZoneStat[] }>("/parking-zones", { signal });
  },
};
