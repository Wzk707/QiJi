import sharp from "sharp";

const MODEL = "tongyi-embedding-vision-flash";
const ENDPOINT = "https://dashscope.aliyuncs.com/api/v1/services/embeddings/multimodal-embedding/multimodal-embedding";
const TEXTS = ["黑色水杯", "红色雨伞", "图书馆的桌子"];
const MAX_IMAGE_BYTES = 3_000_000;

function cosine(a, b) {
  if (a.length !== b.length) throw new Error(`向量维度不同：${a.length} 和 ${b.length}`);
  const norm = Math.hypot(...a) * Math.hypot(...b);
  if (!norm) throw new Error("无法计算零向量的余弦相似度。");
  return a.reduce((sum, value, index) => sum + value * b[index], 0) / norm;
}

async function main(key) {
  const photo = process.argv[2];
  if (!photo) throw new Error('用法：node --env-file=.env.local scripts/test-dashscope-embedding.mjs "水杯照片.jpg"');
  if (!key) throw new Error("请在 .env.local 中配置 DASHSCOPE_API_KEY。");

  const image = sharp(photo);
  const { format } = await image.metadata();
  if (format !== "jpeg" && format !== "png") throw new Error("请选择 JPG 或 PNG 照片。");
  const jpeg = await image.rotate().resize(1280, 1280, { fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#ffffff" }).jpeg({ quality: 78 }).toBuffer();
  if (jpeg.length >= MAX_IMAGE_BYTES) throw new Error(`压缩后的 JPG 为 ${jpeg.length} 字节，超出 3 MB 限制。`);
  console.log(`模型：${MODEL}\n图片：JPG，${jpeg.length} 字节`);

  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(45_000),
    body: JSON.stringify({
      model: MODEL,
      input: { contents: [...TEXTS.map(text => ({ text })), { image: `data:image/jpeg;base64,${jpeg.toString("base64")}` }] },
    }),
  });
  const body = await response.text();
  const status = `HTTP ${response.status} ${response.statusText}`.trimEnd();
  if (!response.ok) throw new Error(`百炼返回 ${status}\n${body}`);
  let result;
  try {
    result = JSON.parse(body);
  } catch {
    throw new Error(`百炼返回 ${status}，响应无法解析为 JSON\n${body}`);
  }
  const vectors = result?.output?.embeddings;
  const textVectors = TEXTS.map((_, index) => Array.isArray(vectors) && vectors.find(entry => entry?.index === index)?.embedding);
  const picture = Array.isArray(vectors) && vectors.find(entry => entry?.index === TEXTS.length)?.embedding;
  if (result?.code || ![...textVectors, picture].every(vector => Array.isArray(vector) && vector.length && vector.every(Number.isFinite))) {
    throw new Error(`百炼返回 ${status}，缺少有效的独立向量\n${body}`);
  }
  console.log(`图片向量维度：${picture.length}`);
  for (const [index, text] of TEXTS.entries()) {
    console.log(`「${text}」向量维度：${textVectors[index].length}，余弦相似度：${cosine(textVectors[index], picture).toFixed(9)}`);
  }
  console.log(`请求 ID：${result.request_id ?? "未返回"}`);
}

const key = process.env.DASHSCOPE_API_KEY?.trim();
try {
  await main(key);
} catch (error) {
  const details = [error.stack ?? String(error), error.cause?.stack].filter(Boolean).join("\n");
  console.error(key ? details.replaceAll(key, "[REDACTED]") : details);
  process.exitCode = 1;
}
