import { readDatabase } from "@/lib/db/store";
import type { ItemResponse } from "@/types/api";
import { ApiError, json, respond } from "../../_http";
import { findItem } from "../../_items";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export function GET(_request: Request, context: Context): Promise<Response> {
  return respond(async () => {
    const { id } = await context.params;
    const { items } = await readDatabase();
    return json<ItemResponse>({ item: findItem(items, id).item });
  });
}

export function PATCH() {
  return respond(async () => {
    throw new ApiError(409, "claim_flow_required", "请在认领流程中确认交接。");
  });
}
