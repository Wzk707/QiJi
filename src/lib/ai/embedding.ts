import { createHash } from "node:crypto";
import { readFile, realpath, stat } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import sharp from "sharp";
import type { Item } from "@/types/api";
import { recordAiCall } from "@/lib/domain/telemetry";
import { resolveUploadedImagePath } from "@/lib/image-storage";
import { hasEmbedding } from "./embedding-vector.mjs";

export { hasEmbedding };

const model = "tongyi-embedding-vision-flash";
const endpoint = "https://dashscope.aliyuncs.com/api/v1/services/embeddings/multimodal-embedding/multimodal-embedding";
const maxImageBytes = 3_000_000;
let warnedMissingKey = false;

async function imageBytes(source: string): Promise<Buffer> {
  const data = /^data:image\/(?:jpeg|png|bmp|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/i.exec(source);
  if (data) {
    if (data[1].length > 4_000_000) throw new Error("图片超出 Base64 输入限制");
    return Buffer.from(data[1], "base64");
  }
  if (source.startsWith("/uploads/")) {
    const upload = resolveUploadedImagePath(source);
    if (!upload) throw new Error("上传图片路径无效");
    const info = await stat(/*turbopackIgnore: true*/ upload);
    if (!info.isFile() || info.size > 20_000_000) throw new Error("图片文件无效或过大");
    return readFile(/*turbopackIgnore: true*/ upload);
  }
  // Only read files under public. Never fetch a user-supplied remote URL from the server.
  if (!/^\/[a-z0-9/_ .-]+$/i.test(source)) throw new Error("外部图片地址不支持向量化，请上传本地照片");
  const directory = await realpath(resolve("public"));
  const file = await realpath(/*turbopackIgnore: true*/ resolve(directory, "." + source));
  const path = relative(directory, file);
  if (!path || path.startsWith("..") || isAbsolute(path)) throw new Error("图片路径超出公开资源目录");
  const info = await stat(/*turbopackIgnore: true*/ file);
  if (!info.isFile() || info.size > 20_000_000) throw new Error("图片文件无效或过大");
  return readFile(/*turbopackIgnore: true*/ file);
}

async function prepareImage(source: string) {
  const bytes = await imageBytes(source);
  if (bytes.subarray(0, 2).toString("ascii") === "BM") {
    if (bytes.length >= maxImageBytes) throw new Error("BMP 超过 3 MB，请先压缩或转为 JPG");
    return "data:image/bmp;base64," + bytes.toString("base64");
  }
  const jpeg = await sharp(bytes, { limitInputPixels: 25_000_000 })
    .rotate().resize(1280, 1280, { fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#fff" }).jpeg({ quality: 78 }).toBuffer();
  if (jpeg.length >= maxImageBytes) throw new Error("压缩后的 JPG 超过 3 MB");
  return "data:image/jpeg;base64," + jpeg.toString("base64");
}

export function itemEmbeddingText(item: Pick<Item, "title" | "color" | "tags" | "description">) {
  return [item.title, item.color, ...item.tags, item.description].filter(Boolean).join(" ").slice(0, 1000);
}

export function itemEmbeddingFingerprint(item: Pick<Item, "title" | "color" | "tags" | "description" | "imageUrl">): string {
  return createHash("sha256")
    .update(JSON.stringify({ text: itemEmbeddingText(item), imageUrl: item.imageUrl ?? null }))
    .digest("hex");
}

export async function embed({ description, image }: { description?: string; image?: string }): Promise<number[] | undefined> {
  const startedAt = Date.now();
  const key = process.env.DASHSCOPE_API_KEY?.trim();
  if (!key) {
    recordAiCall("dashscope", false, true, Date.now() - startedAt);
    if (!warnedMissingKey) {
      warnedMissingKey = true;
      console.warn("[embedding] DASHSCOPE_API_KEY 未配置，使用标签匹配");
    }
    return;
  }

  try {
    const content = image ? { image: await prepareImage(image) } : { text: description };
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({ model, input: { contents: [content] } }),
      redirect: "error",
      signal: AbortSignal.timeout(7000),
    });
    const body = await response.text();
    if (!response.ok) throw new Error("HTTP " + response.status + " " + body);
    const result = JSON.parse(body);
    const vector: unknown = result?.output?.embeddings?.find((entry: { index: number }) => entry.index === 0)?.embedding;
    if (!hasEmbedding(vector)) throw new Error("百炼未返回有效的 768 维向量，request_id=" + result?.request_id);
    recordAiCall("dashscope", true, false, Date.now() - startedAt);
    return vector;
  } catch (error) {
    recordAiCall("dashscope", false, true, Date.now() - startedAt);
    const message = error instanceof Error ? error.message : String(error);
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : "";
    console.warn("[embedding] 向量生成失败，使用标签匹配", (message + " " + cause).replaceAll(key, "[REDACTED]").replace(/data:image\/[^,\s]+,[A-Za-z0-9+/=]+/g, "[IMAGE]").slice(0, 1000));
  }
}

export function cosine(a: number[], b: number[]) {
  let dot = 0;
  for (let index = 0; index < a.length; index++) dot += a[index] * b[index];
  return dot / (Math.hypot(...a) * Math.hypot(...b));
}

export function calibratedScore(raw: number, modality: "cross" | "same" = "cross") {
  if (modality === "same") {
    // Text-to-text / image-to-image cosines sit around 0.50-0.65 for unrelated campus posts and 0.78-0.96 for true matches.
    return Math.round(Math.min(98, Math.max(15, 15 + 210 * (raw - 0.50))));
  }
  // Cross-modal text-to-image cosines sit around 0.02-0.06 for unrelated items and 0.16-0.28 for strong matches.
  return Math.round(Math.min(98, Math.max(20, 20 + 300 * raw)));
}
