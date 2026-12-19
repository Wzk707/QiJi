import { readDatabase, updateDatabase } from "@/lib/db/store";
import type { ClaimReviewResponse, ClaimStatusResponse } from "@/types/api";
import { ApiError, json, respond } from "../../_http";
import { findItem } from "../../_items";
import { choice, readObject } from "../../_validation";
import { findClaim, isClaimReviewer, publicClaim } from "../_records";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export function GET(_request: Request, context: Context): Promise<Response> {
  return respond(async () => {
    const { id } = await context.params;
    const { claims, items } = await readDatabase();
    const claim = findClaim(claims, id);
    const { item } = findItem(items, claim.itemId);
    return json<ClaimStatusResponse>({ claim: publicClaim(claim), itemStatus: item.status });
  });
}

export function PATCH(request: Request, context: Context): Promise<Response> {
  return respond(async () => {
    if (!isClaimReviewer(request)) {
      throw new ApiError(403, "reviewer_required", "请切换到拾主或管理员演示身份。");
    }
    const { id } = await context.params;
    const body = await readObject(request);
    const action = choice(body.action, ["confirm", "reject"], "复核操作");
    const status = action === "confirm" ? "approved" : "rejected";
    const result = await updateDatabase(({ items, claims }) => {
      const claim = findClaim(claims, id);
      const { item } = findItem(items, claim.itemId);
      if (claim.status === status) return { claim: publicClaim(claim), item };
      if (claim.status !== "pending" || item.status === "resolved") {
        throw new ApiError(409, "claim_closed", "这条申请已处理，请刷新认领记录。");
      }

      const now = new Date().toISOString();
      claim.status = status;
      claim.updatedAt = now;
      const remaining = claims.filter((candidate) => candidate.itemId === item.id && candidate.status === "pending");
      if (action === "confirm") {
        for (const other of remaining) {
          other.status = "rejected";
          other.updatedAt = now;
        }
        item.status = "resolved";
      } else {
        item.status = remaining.length ? "verifying" : "open";
      }
      item.updatedAt = now;
      return { claim: publicClaim(claim), item };
    });
    return json<ClaimReviewResponse>(result);
  });
}
