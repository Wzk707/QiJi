import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { SqliteEngine } from "../src/lib/db/sqlite-engine";
import { hasEmbedding } from "../src/lib/ai/embedding-vector.mjs";
import type { Database } from "../src/lib/db/store";

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

function verifyConsistency(source: Database, target: Database) {
  const errors: string[] = [];
  if (source.items.length !== target.items.length) {
    errors.push(`物品条数不一致：源=${source.items.length}，目标=${target.items.length}`);
  }
  const sourceItemIds = new Set(source.items.map(({ item }) => item.id));
  const validSourceClaims = source.claims.filter((claim) => sourceItemIds.has(claim.itemId));
  if (validSourceClaims.length !== target.claims.length) {
    errors.push(`认领条数不一致：源=${validSourceClaims.length}，目标=${target.claims.length}`);
  }
  if ((source.agentTasks?.length ?? 0) !== (target.agentTasks?.length ?? 0)) {
    errors.push(`小智任务条数不一致：源=${source.agentTasks?.length ?? 0}，目标=${target.agentTasks?.length ?? 0}`);
  }
  if ((source.claimNotices?.length ?? 0) !== (target.claimNotices?.length ?? 0)) {
    errors.push(`通知条数不一致：源=${source.claimNotices?.length ?? 0}，目标=${target.claimNotices?.length ?? 0}`);
  }

  const targetById = new Map(target.items.map((record) => [record.item.id, record]));
  let verifiedVectors = 0;
  let minCosine = 1;
  for (const record of source.items) {
    const matched = targetById.get(record.item.id);
    if (!matched) {
      errors.push(`缺失物品 ID：${record.item.id}`);
      continue;
    }
    if (hasEmbedding(record.embedding)) {
      if (!hasEmbedding(matched.embedding)) {
        errors.push(`缺失向量：${record.item.id}`);
      } else {
        const sim = cosine(record.embedding!, matched.embedding!);
        if (sim < minCosine) minCosine = sim;
        if (sim < 0.999999) errors.push(`向量偏差：${record.item.id} (cosine=${sim.toFixed(6)})`);
        verifiedVectors += 1;
      }
    }
  }
  return { errors, verifiedVectors, minCosine };
}

function main() {
  const verifyOnly = process.argv.includes("--verify-only");
  const fromPath = resolve(argValue("--from") || process.env.CAMPUS_DATA_FILE?.trim() || "data/campus.json");
  const toPath = resolve(argValue("--to") || process.env.CAMPUS_SQLITE_FILE?.trim() || "data/campus.sqlite");

  if (!existsSync(fromPath)) {
    console.error(`[迁移失败] 源 JSON 文件不存在：${fromPath}`);
    process.exitCode = 1;
    return;
  }

  const raw = readFileSync(fromPath, "utf8");
  const source: Database = JSON.parse(raw);
  if (source?.version !== 1 || !Array.isArray(source.items) || !Array.isArray(source.claims)) {
    console.error("[迁移失败] 源 JSON 格式不符合智寻校园数据库契约（version=1）。");
    process.exitCode = 1;
    return;
  }

  let backupFile: string | undefined;
  if (!verifyOnly && existsSync(toPath)) {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    backupFile = `${toPath}.${stamp}.bak`;
    mkdirSync(dirname(backupFile), { recursive: true });
    copyFileSync(toPath, backupFile);
  }

  const engine = new SqliteEngine(toPath);
  try {
    if (!verifyOnly) {
      engine.writeSnapshot(source);
    }
    const target = engine.readSnapshot();
    const check = engine.integrityCheck();
    const result = verifyConsistency(source, target);

    if (check !== "ok") {
      result.errors.push(`SQLite 完整性校验失败：${check}`);
    }

    const summary = {
      mode: verifyOnly ? "verify-only" : "migrate",
      schemaVersion: engine.schemaVersion(),
      journalMode: engine.journalMode,
      integrity: check,
      backupCreated: Boolean(backupFile),
      counts: engine.tableCounts(),
      verifiedVectors: result.verifiedVectors,
      minVectorCosine: Number(result.minCosine.toFixed(6)),
      ok: result.errors.length === 0,
      errors: result.errors,
    };

    console.log(JSON.stringify(summary, null, 2));
    if (!summary.ok) process.exitCode = 1;
  } finally {
    engine.close();
  }
}

main();
