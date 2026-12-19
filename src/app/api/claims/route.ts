import { randomUUID } from "node:crypto";
import { normalizeText } from "@/lib/db/item-text";
import { readDatabase, updateDatabase, type StoredClaim } from "@/lib/db/store";
import { answersMatch } from "@/lib/db/verification";
import {
  MIN_CLAIM_EVIDENCE_LENGTH, type ClaimListResponse, type ClaimReviewListResponse, type CreateClaimResponse,
} from "@/types/api";
import { ApiError, json, respond } from "../_http";
import { findClaimableItem, findItem, findVerifiableItem } from "../_items";
import { choice, readAnswers, readObject, requiredString } from "../_validation";
import { isClaimReviewer, publicClaim, reviewClaim } from "./_records";

export const runtime = "nodejs";

export function GET(request: Request): Promise<Response> {
  return respond(async () => {
    const itemId = requiredString(new URL(request.url).searchParams.get("itemId") ?? undefined, "物品 ID", 80);
    const { items, claims } = await readDatabase();
    findItem(items, itemId);
    const result = claims.filter((claim) => claim.itemId === itemId).reverse();
    if (isClaimReviewer(request)) {
      return json<ClaimReviewListResponse>({ claims: result.map(reviewClaim), total: result.length });
    }
    return json<ClaimListResponse>({ claims: result.map(publicClaim), total: result.length });
  });
}

export function POST(request: Request): Promise<Response> {
  return respond(async () => {
    const body = await readObject(request);
    const itemId = requiredString(body.itemId, "物品 ID", 80);
    const claimantName = requiredString(body.claimantName, "申请人名称", 60);
    const applicant = normalizeText(claimantName);
    if (!applicant) throw new ApiError(400, "invalid_claimant", "请填写可辨认的申请人名称。");

    const method = choice(body.method ?? "automatic", ["automatic", "manual"], "认领方式");
    const answers = method === "automatic" ? readAnswers(body.answers) : undefined;
    const evidence = method === "manual" ? requiredString(body.evidence, "补充说明", 600) : undefined;
    if (evidence && normalizeText(evidence).length < MIN_CLAIM_EVIDENCE_LENGTH) {
      throw new ApiError(400, "evidence_too_short",
        `请补充丢失时间、地点或物品特征，至少写 ${MIN_CLAIM_EVIDENCE_LENGTH} 个文字或数字。`);
    }
    const result = await updateDatabase(({ items, claims }) => {
      const { item, secretHint } = method === "manual"
        ? findClaimableItem(items, itemId)
        : findVerifiableItem(items, itemId);
      const passed = answers ? answersMatch(secretHint, answers) : false;
      const pending = claims.filter((claim) => claim.itemId === itemId && claim.status === "pending");
      const ownPending = pending.find((claim) => normalizeText(claim.claimantName) === applicant);
      if (method === "manual" && ownPending) return { claim: ownPending, created: false };

      const automatic = pending.find((claim) => claim.method !== "manual");
      if (passed && automatic && automatic.id !== ownPending?.id) {
        throw new ApiError(409, "claim_pending", "已有通过自动核验的申请，可以提交说明请拾主比较。");
      }
      if (passed && ownPending && ownPending.method !== "manual") return { claim: ownPending, created: false };

      const now = new Date().toISOString();
      const claim: StoredClaim = {
        id: randomUUID(), itemId, claimantName, passed, method,
        status: passed || method === "manual" ? "pending" : "rejected",
        createdAt: now, updatedAt: now, evidence,
      };
      if (passed && ownPending) {
        ownPending.method = "automatic";
        ownPending.passed = true;
        ownPending.updatedAt = now;
        delete ownPending.evidence;
        return { claim: ownPending, created: false };
      }

      claims.push(claim);
      if (claim.status === "pending" && item.status === "open") {
        item.status = "verifying";
        item.updatedAt = now;
      }
      return { claim, created: true };
    });
    return json<CreateClaimResponse>({
      claim: publicClaim(result.claim), passed: result.claim.passed,
    }, result.created ? 201 : 200);
  });
}
