import { randomUUID } from "node:crypto";
import { normalizeText } from "@/lib/db/item-text";
import { readDatabase, updateDatabase } from "@/lib/db/store";
import { answersMatch } from "@/lib/db/verification";
import type { Claim, ClaimListResponse, CreateClaimResponse } from "@/types/api";
import { ApiError, json, respond } from "../_http";
import { findItem, findVerifiableItem } from "../_items";
import { readAnswers, readObject, requiredString } from "../_validation";

export const runtime = "nodejs";

export function GET(request: Request): Promise<Response> {
  return respond(async () => {
    const itemId = requiredString(new URL(request.url).searchParams.get("itemId") ?? undefined, "物品 ID", 80);
    const { items, claims } = await readDatabase();
    findItem(items, itemId);
    const result = claims.filter((claim) => claim.itemId === itemId).reverse();
    return json<ClaimListResponse>({ claims: result, total: result.length });
  });
}

export function POST(request: Request): Promise<Response> {
  return respond(async () => {
    const body = await readObject(request);
    const itemId = requiredString(body.itemId, "物品 ID", 80);
    const claimantName = requiredString(body.claimantName, "申请人名称", 60);
    const answers = readAnswers(body.answers);
    const result = await updateDatabase(({ items, claims }) => {
      const { item, secretHint } = findVerifiableItem(items, itemId);
      const passed = answersMatch(secretHint, answers);
      const active = claims.find((claim) => claim.itemId === itemId && claim.status === "pending");
      if (passed && active) {
        if (normalizeText(active.claimantName) === normalizeText(claimantName)) {
          return { claim: active, created: false };
        }
        throw new ApiError(409, "claim_pending", "已有通过核验的申请等待拾主确认。");
      }
      const now = new Date().toISOString();
      const claim: Claim = {
        id: randomUUID(), itemId, claimantName, passed, status: passed ? "pending" : "rejected",
        createdAt: now, updatedAt: now,
      };
      claims.push(claim);
      if (passed && item.status === "open") {
        item.status = "verifying";
        item.updatedAt = now;
      }
      return { claim, created: true };
    });
    return json<CreateClaimResponse>({ claim: result.claim, passed: result.claim.passed }, result.created ? 201 : 200);
  });
}
