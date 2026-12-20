import { analyze } from "@/lib/ai/analyze";
import { json } from "../../_http";
import { rateLimited } from "../../_rate-limit";
import { IMAGE_JSON_LIMIT, imageDataUrl, invalid, optionalString, readObject } from "../../_validation";

export const runtime = "nodejs";

export function POST(request: Request): Promise<Response> {
  return rateLimited(request, async () => {
    const body = await readObject(request, IMAGE_JSON_LIMIT);
    const description = optionalString(body.description, "物品描述", 1000) ?? "";
    const imageBase64 = optionalString(body.imageBase64, "图片", IMAGE_JSON_LIMIT);
    if (!description && !imageBase64) invalid("请上传照片或输入一段物品描述。");
    return json(await analyze(description, imageBase64 ? imageDataUrl(imageBase64) : undefined));
  });
}
