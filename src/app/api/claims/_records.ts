import type { StoredClaim } from "@/lib/db/store";
import type { Claim, ClaimForReview } from "@/types/api";
import { ApiError } from "../_http";

export function isClaimReviewer(request: Request): boolean {
  const role = request.headers.get("x-demo-role");
  return role === "finder" || role === "admin";
}

export function publicClaim(claim: StoredClaim): Claim {
  const { id, itemId, claimantName, passed, status, method, createdAt, updatedAt } = claim;
  return { id, itemId, claimantName, passed, status, method: method ?? "automatic", createdAt, updatedAt };
}

export function reviewClaim(claim: StoredClaim): ClaimForReview {
  return { ...publicClaim(claim), evidence: claim.evidence };
}

export function findClaim(claims: StoredClaim[], id: string): StoredClaim {
  const claim = claims.find((candidate) => candidate.id === id);
  if (!claim) throw new ApiError(404, "claim_not_found", "找不到这条认领申请。");
  return claim;
}
