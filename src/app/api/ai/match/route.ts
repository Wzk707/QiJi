import { matchItems } from "@/lib/ai/match";
import { readDatabase, updateDatabase } from "@/lib/db/store";
import { json, respond } from "../../_http";
import { findItem } from "../../_items";
import { readObject, requiredString } from "../../_validation";

export const runtime = "nodejs";

export function POST(request: Request): Promise<Response> {
  return respond(async () => {
    const body = await readObject(request);
    const itemId = requiredString(body.itemId, "物品 ID", 80);
    const { items } = await readDatabase();
    const source = findItem(items, itemId);
    const result = await matchItems(source.item, items.map(({ item }) => item));
    const ids = new Set(result.matches.filter(({ score }) => score >= 55).map(({ item }) => item.id));
    if (!source.firstMatchedAt && ids.size) {
      await updateDatabase(({ items: current }) => {
        const target = current.find(({ item }) => item.id === itemId && item.createdAt === source.item.createdAt);
        if (target && !target.firstMatchedAt && current.some(({ item }) => ids.has(item.id))) {
          target.firstMatchedAt = new Date().toISOString();
        }
      });
    }
    return json(result);
  });
}
