import { ApiError } from "./_http";

const JSON_LIMIT = 32_768;
const IMAGE_BASE64_LIMIT = 3_500_000;
export const IMAGE_JSON_LIMIT = IMAGE_BASE64_LIMIT + JSON_LIMIT;

export function invalid(message: string): never {
  throw new ApiError(400, "invalid_input", message);
}

export async function readObject(request: Request, limit = JSON_LIMIT): Promise<Record<string, unknown>> {
  const reader = request.body?.getReader();
  if (!reader) invalid("请提交 JSON 对象。");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "";
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel().catch(() => undefined);
        throw new ApiError(413, "payload_too_large", "内容过大，请压缩图片后重试。");
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    const result: unknown = JSON.parse(text);
    if (!result || typeof result !== "object" || Array.isArray(result)) invalid("请提交 JSON 对象。");
    return result as Record<string, unknown>;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    invalid("无法读取 JSON 请求内容。");
  } finally {
    reader.releaseLock();
  }
}

export function optionalString(value: unknown, label: string, max: number): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") invalid(`${label}必须是文本。`);
  const trimmed = value.trim();
  if (trimmed.length > max) invalid(`${label}不能超过 ${max} 字符。`);
  return trimmed || undefined;
}

export function requiredString(value: unknown, label: string, max: number): string {
  return optionalString(value, label, max) || invalid(`请填写${label}。`);
}

export function choice<T extends string>(value: unknown, choices: readonly T[], label: string): T {
  const selected = choices.find((option) => value === option);
  return selected ?? invalid(`${label}不在可选范围内。`);
}

export function readAnswers(value: unknown): string[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 2) invalid("请按题目顺序提交 1–2 个回答。");
  return value.map((answer) => requiredString(answer, "核验答案", 240));
}

export function imageDataUrl(value: string, allowBmp = false): string {
  const dataUrl = /^data:(image\/(?:jpeg|png|webp|gif|bmp));base64,(.+)$/i.exec(value);
  const base64 = dataUrl?.[2] ?? value;
  if (base64.length > IMAGE_BASE64_LIMIT) {
    throw new ApiError(413, "payload_too_large", "图片过大，请压缩后重试。");
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64) || base64.length % 4 === 1) invalid("图片需要有效的 Base64 编码。");
  const bytes = Buffer.from(base64.slice(0, 16), "base64");
  const hex = bytes.toString("hex");
  const ascii = bytes.toString("ascii");
  const mime = hex.startsWith("ffd8ff") ? "image/jpeg"
    : hex.startsWith("89504e470d0a1a0a") ? "image/png"
      : /^GIF8[79]a/.test(ascii) ? "image/gif"
        : ascii.startsWith("RIFF") && ascii.slice(8, 12) === "WEBP" ? "image/webp"
        : allowBmp && ascii.startsWith("BM") ? "image/bmp"
          : undefined;
  if (!mime || (dataUrl && mime !== dataUrl[1].toLowerCase())) {
    invalid(allowBmp ? "图片格式须为 JPEG、PNG、BMP、WebP 或 GIF。" : "图片格式须为 JPEG、PNG、WebP 或 GIF。");
  }
  return `data:${mime};base64,${base64}`;
}

export function publicImage(value: unknown): string | undefined {
  const image = optionalString(value, "图片地址", IMAGE_JSON_LIMIT);
  if (!image) return undefined;
  if (image.startsWith("data:")) return imageDataUrl(image, true);
  if (image.length <= 2048 && /^\/(?![\\/])/.test(image) && !image.includes("\\")) return image;
  try {
    const url = new URL(image);
    if (image.length <= 2048 && url.protocol === "https:" && !url.username && !url.password) return url.href;
  } catch {
    // Fall through to the validation error.
  }
  invalid("图片地址须为 HTTPS、本地资源路径或图片 Base64 Data URL。");
}
