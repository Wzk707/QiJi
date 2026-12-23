import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, stat, unlink, writeFile } from "node:fs/promises";
import { dirname, extname, isAbsolute, relative, resolve } from "node:path";
import sharp from "sharp";
import { uploadsDirectory } from "./storage-paths";

export const UPLOAD_URL_PREFIX = "/uploads/";

const DATA_URL_PATTERN = /^data:(image\/(?:jpeg|png|webp|gif|bmp));base64,([A-Za-z0-9+/]+={0,2})$/i;
const UPLOAD_KEY_PATTERN = /^items\/\d{4}\/\d{2}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:webp|jpe?g|png)$/i;
const MAX_SOURCE_BYTES = 2_800_000;
const MAX_OUTPUT_BYTES = 2_000_000;
const MAX_OUTPUT_DIMENSION = 1600;
const MAX_INPUT_PIXELS = 25_000_000;

export class ImageStorageError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    this.name = "ImageStorageError";
  }
}

function decodeDataUrl(dataUrl: string): Buffer {
  const match = DATA_URL_PATTERN.exec(dataUrl);
  if (!match) throw new ImageStorageError(400, "invalid_input", "图片格式须为 JPEG、PNG、WebP、GIF 或 BMP 的 Base64 Data URL。");
  const bytes = Buffer.from(match[2], "base64");
  if (bytes.length === 0) throw new ImageStorageError(400, "invalid_input", "图片内容为空。");
  if (bytes.length > MAX_SOURCE_BYTES) throw new ImageStorageError(413, "payload_too_large", "图片过大，请压缩后重试。");
  return bytes;
}

/** Re-encode and persist an uploaded image; returns the public `/uploads/...` URL. */
export async function saveImageDataUrl(dataUrl: string): Promise<string> {
  const source = decodeDataUrl(dataUrl);
  let output: Buffer;
  try {
    output = await sharp(source, { failOn: "error", limitInputPixels: MAX_INPUT_PIXELS })
      .rotate()
      .flatten({ background: "#ffffff" })
      .resize(MAX_OUTPUT_DIMENSION, MAX_OUTPUT_DIMENSION, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80, effort: 4 })
      .toBuffer();
  } catch {
    throw new ImageStorageError(400, "invalid_input", "图片无法解析，请更换照片后重试。");
  }
  if (output.length > MAX_OUTPUT_BYTES) {
    throw new ImageStorageError(413, "payload_too_large", "图片处理后仍然过大，请更换照片后重试。");
  }

  const now = new Date();
  const year = String(now.getUTCFullYear());
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  const relativePath = `items/${year}/${month}/${randomUUID()}.webp`;
  const target = resolveUploadKey(relativePath);
  await mkdir(dirname(target), { recursive: true, mode: 0o700 });
  const temporary = `${target}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, output, { flag: "wx", mode: 0o600 });
    await rename(temporary, target);
  } finally {
    await rm(temporary, { force: true }).catch(() => undefined);
  }
  return `${UPLOAD_URL_PREFIX}${relativePath}`;
}

function resolveUploadKey(relativePath: string): string {
  if (!UPLOAD_KEY_PATTERN.test(relativePath)) {
    throw new ImageStorageError(404, "not_found", "图片不存在。");
  }
  const root = resolve(uploadsDirectory());
  const full = resolve(root, relativePath);
  const inside = relative(root, full);
  if (!inside || inside.startsWith("..") || isAbsolute(inside)) {
    throw new ImageStorageError(404, "not_found", "图片不存在。");
  }
  return full;
}

/** Resolve a `/uploads/...` URL or relative key to a path under the uploads directory. */
export function resolveUploadedImagePath(value: string): string | undefined {
  const relativePath = value.startsWith(UPLOAD_URL_PREFIX) ? value.slice(UPLOAD_URL_PREFIX.length) : value;
  if (!UPLOAD_KEY_PATTERN.test(relativePath)) return undefined;
  try {
    return resolveUploadKey(relativePath);
  } catch {
    return undefined;
  }
}

export function isUploadedImageUrl(value: string | undefined): value is string {
  return Boolean(value?.startsWith(UPLOAD_URL_PREFIX) && resolveUploadedImagePath(value));
}

export function uploadContentType(filePath: string): string {
  switch (extname(filePath).toLowerCase()) {
    case ".webp": return "image/webp";
    case ".png": return "image/png";
    case ".jpg":
    case ".jpeg": return "image/jpeg";
    default: return "application/octet-stream";
  }
}

export async function readUploadedImage(value: string): Promise<{ bytes: Buffer; contentType: string } | undefined> {
  const file = resolveUploadedImagePath(value);
  if (!file) return undefined;
  try {
    const info = await stat(/*turbopackIgnore: true*/ file);
    if (!info.isFile() || info.size > MAX_OUTPUT_BYTES) return undefined;
    return { bytes: await readFile(/*turbopackIgnore: true*/ file), contentType: uploadContentType(file) };
  } catch {
    return undefined;
  }
}

export async function readUploadedImageAsDataUrl(value: string): Promise<string | undefined> {
  const image = await readUploadedImage(value);
  if (!image) return undefined;
  return `data:${image.contentType};base64,${image.bytes.toString("base64")}`;
}

export async function deleteUploadedImage(value: string): Promise<void> {
  const file = resolveUploadedImagePath(value);
  if (!file) return;
  try {
    await unlink(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}
