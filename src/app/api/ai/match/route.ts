import { matchPostedItem, searchMatches } from "@/lib/ai/discovery";
import { readDatabase, updateDatabase } from "@/lib/db/store";
import { recordMatch } from "@/lib/domain/telemetry";
import { POST_TYPES } from "@/types/api";
import { json } from "../../_http";
import { rateLimited } from "../../_rate-limit";
import { findItem } from "../../_items";
import { IMAGE_JSON_LIMIT, choice, imageDataUrl, invalid, optionalString, readObject, requiredString } from "../../_validation";

export const runtime = "nodejs";

export function POST(request: Request): Promise<Response> {
  return rateLimited(request, async () => {
    const body = await readObject(request, IMAGE_JSON_LIMIT);
    if (body.itemId === undefined) {
      const startedAt = Date.now();
      const description = optionalString(body.description, "物品描述", 1000) ?? "";
      const image = optionalString(body.imageBase64, "图片", IMAGE_JSON_LIMIT);
      if (!description && !image) invalid("请描述物品或上传照片。");
      const targetType = body.targetType === undefined ? undefined : choice(body.targetType, POST_TYPES, "匹配目标");
      const photo = image ? imageDataUrl(image, true) : undefined;
      const result = await searchMatches(description, photo, (await readDatabase()).items, targetType);
      recordMatch(Date.now() - startedAt, result.matches.length);
      return json(result);
    }
    const startedAt = Date.now();
    const itemId = requiredString(body.itemId, "物品 ID", 80);
    const { items } = await readDatabase();
    const source = findItem(items, itemId);
    const result = await matchPostedItem(source, items);
    recordMatch(Date.now() - startedAt, result.matches.length);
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
