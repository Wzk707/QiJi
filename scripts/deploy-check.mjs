import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import nextEnv from "@next/env";
import { hasEmbedding } from "../src/lib/ai/embedding-vector.mjs";

function report(ok, message) {
  console.log(`[${ok ? "通过" : "待处理"}] ${message}`);
  if (!ok) process.exitCode = 1;
}

const [major, minor] = process.versions.node.split(".").map(Number);
report(major > 20 || (major === 20 && minor >= 9), `Node.js ${process.versions.node}（最低 20.9）`);

const envFile = { path: ".env.local", env: {} };
const keys = ["ZHIPU_API_KEY", "DASHSCOPE_API_KEY"];
try {
  envFile.contents = await readFile(envFile.path, "utf8");
  // Check the file itself even when an interactive shell supplies different keys.
  for (const key of keys) delete process.env[key];
  nextEnv.processEnv([envFile], process.cwd(), { info() {}, error() { throw new Error("env"); } }, true);
  report(true, ".env.local 可读取");
} catch {
  report(false, ".env.local 缺失或无法读取、解析");
}
for (const key of keys) {
  const configured = Boolean(envFile.env[key]?.trim());
  report(configured, `${key} ${configured ? "已配置" : "缺失或为空"}`);
}

const file = resolve(process.env.CAMPUS_DATA_FILE?.trim() || "data/campus.json");
const directory = dirname(file);
const probe = join(directory, `.deploy-check-${randomUUID()}.tmp`);
try {
  await mkdir(directory, { recursive: true });
  await writeFile(probe, "", { flag: "wx", mode: 0o600 });
  await unlink(probe);
  report(true, "数据目录可写");
} catch {
  report(false, "无法在数据目录创建或删除临时文件，请检查服务账号的权限");
}

try {
  const database = JSON.parse(await readFile(file, "utf8"));
  const demo = database.items.filter(record => record.item.isDemo);
  const count = demo.filter(record => hasEmbedding(record.embedding)).length;
  const complete = demo.length > 0 && count === demo.length;
  const percent = demo.length ? Math.round(count * 100 / demo.length) : 0;
  report(complete, `模拟物品向量覆盖 ${count}/${demo.length}（${percent}%）${complete ? "" : "，请检查种子数据并运行 npm run embedding:backfill"}`);
} catch {
  report(false, "无法读取演示数据库，请检查数据文件或运行 npm run embedding:backfill 初始化并补算");
}
