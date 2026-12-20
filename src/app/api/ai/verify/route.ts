import { ApiError, respond } from "../../_http";

export const runtime = "nodejs";

export function POST() {
  return respond(async () => {
    throw new ApiError(409, "claim_flow_required", "请从物品详情进入认领验证。");
  });
}
