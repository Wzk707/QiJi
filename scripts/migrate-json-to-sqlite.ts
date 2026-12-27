import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { SqliteEngine } from "../src/lib/db/sqlite-engine";
import { hasEmbedding } from "../src/lib/ai/embedding-vector.mjs";
import type { Database, StoredClaim } from "../src/lib/db/store";
import type { StoredItem } from "../src/types/api";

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

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.keys(value as Record<string, unknown>)
      .sort()
      .filter((key) => (value as Record<string, unknown>)[key] !== undefined)
      .map((key) => `${JSON.stringify(key)}:${canonicalJson((value as Record<string, unknown>)[key])}`);
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

function diffItemFields(a: StoredItem, b: StoredItem): string[] {
  const fields: Array<[string, unknown, unknown]> = [
    ["type", a.item.type, b.item.type],
    ["title", a.item.title, b.item.title],
    ["category", a.item.category, b.item.category],
    ["location", a.item.location, b.item.location],
    ["campusPlaceId", a.item.campusPlaceId ?? null, b.item.campusPlaceId ?? null],
    ["locationDetail", a.item.locationDetail ?? null, b.item.locationDetail ?? null],
    ["color", a.item.color ?? "", b.item.color ?? ""],
    ["tags", a.item.tags ?? [], b.item.tags ?? []],
    ["description", a.item.description, b.item.description],
    ["imageUrl", a.item.imageUrl ?? null, b.item.imageUrl ?? null],
    ["status", a.item.status, b.item.status],
    ["isDemo", Boolean(a.item.isDemo), Boolean(b.item.isDemo)],
    ["canVerify", Boolean(a.item.canVerify), Boolean(b.item.canVerify)],
    ["occurredAt", a.item.occurredAt, b.item.occurredAt],
    ["createdAt", a.item.createdAt, b.item.createdAt],
    ["updatedAt", a.item.updatedAt, b.item.updatedAt],
    ["ownerId", a.ownerId ?? null, b.ownerId ?? null],
    ["secretHint", a.secretHint ?? null, b.secretHint ?? null],
    ["privatePlace", a.privatePlace ?? null, b.privatePlace ?? null],
    ["privateTime", a.privateTime ?? null, b.privateTime ?? null],
    ["contactInfo", a.contactInfo ?? null, b.contactInfo ?? null],
    ["hasReportedTime", a.hasReportedTime === undefined ? null : Boolean(a.hasReportedTime), b.hasReportedTime === undefined ? null : Boolean(b.hasReportedTime)],
    ["firstMatchedAt", a.firstMatchedAt ?? null, b.firstMatchedAt ?? null],
  ];
  return fields.filter(([, left, right]) => canonicalJson(left) !== canonicalJson(right)).map(([name]) => name);
}

function diffClaimFields(a: StoredClaim, b: StoredClaim): string[] {
  const fields: Array<[string, unknown, unknown]> = [
    ["itemId", a.itemId, b.itemId],
    ["claimantName", a.claimantName, b.claimantName],
    ["passed", Boolean(a.passed), Boolean(b.passed)],
    ["status", a.status, b.status],
    ["method", a.method ?? null, b.method ?? null],
    ["evidence", a.evidence ?? null, b.evidence ?? null],
    ["applicantId", a.applicantId ?? null, b.applicantId ?? null],
    ["finderId", a.finderId ?? null, b.finderId ?? null],
    ["failures", Number(a.failures ?? 0), Number(b.failures ?? 0)],
    ["score", a.score ?? null, b.score ?? null],
    ["round", a.round ?? null, b.round ?? null],
    ["note", a.note ?? null, b.note ?? null],
    ["claimantConfirmed", Boolean(a.claimantConfirmed), Boolean(b.claimantConfirmed)],
    ["finderConfirmed", Boolean(a.finderConfirmed), Boolean(b.finderConfirmed)],
    ["review", a.review ?? null, b.review ?? null],
    ["resolvedAt", a.resolvedAt ?? null, b.resolvedAt ?? null],
    ["createdAt", a.createdAt, b.createdAt],
    ["updatedAt", a.updatedAt, b.updatedAt],
  ];
  return fields.filter(([, left, right]) => canonicalJson(left) !== canonicalJson(right)).map(([name]) => name);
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
  if ((source.agentPhotoDrafts?.length ?? 0) !== (target.agentPhotoDrafts?.length ?? 0)) {
    errors.push(`图片草稿条数不一致：源=${source.agentPhotoDrafts?.length ?? 0}，目标=${target.agentPhotoDrafts?.length ?? 0}`);
  }
  if ((source.claimNotices?.length ?? 0) !== (target.claimNotices?.length ?? 0)) {
    errors.push(`通知条数不一致：源=${source.claimNotices?.length ?? 0}，目标=${target.claimNotices?.length ?? 0}`);
  }

  // Deep field-by-field verification for items (never printing sensitive values).
  const targetById = new Map(target.items.map((record) => [record.item.id, record]));
  let verifiedVectors = 0;
  let minCosine = 1;
  for (const record of source.items) {
    const matched = targetById.get(record.item.id);
    if (!matched) {
      errors.push(`缺失物品 ID：${record.item.id}`);
      continue;
    }
    const mismatched = diffItemFields(record, matched);
    if (mismatched.length > 0) {
      errors.push(`物品字段不一致：${record.item.id}（字段：${mismatched.join(", ")}）`);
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
    } else if (hasEmbedding(matched.embedding)) {
      errors.push(`多出非预期向量：${record.item.id}`);
    }
  }

  // Deep field-by-field verification for claims.
  const targetClaimsById = new Map(target.claims.map((claim) => [claim.id, claim]));
  for (const claim of validSourceClaims) {
    const matched = targetClaimsById.get(claim.id);
    if (!matched) {
      errors.push(`缺失认领 ID：${claim.id}`);
      continue;
    }
    const mismatched = diffClaimFields(claim, matched);
    if (mismatched.length > 0) {
      errors.push(`认领字段不一致：${claim.id}（字段：${mismatched.join(", ")}）`);
    }
  }

  // Deep verification for agent tasks.
  const targetTasksById = new Map((target.agentTasks ?? []).map((task) => [task.id, task]));
  for (const task of source.agentTasks ?? []) {
    const matched = targetTasksById.get(task.id);
    if (!matched) {
      errors.push(`缺失小智任务 ID：${task.id}`);
      continue;
    }
    const fields: Array<[string, unknown, unknown]> = [
      ["session", task.session ?? null, matched.session ?? null],
      ["intent", task.intent ?? "lost", matched.intent ?? "lost"],
      ["details", task.details, matched.details],
      ["clues", task.clues, matched.clues],
      ["initial", task.initial ?? [], matched.initial ?? []],
      ["updates", task.updates ?? [], matched.updates ?? []],
    ];
    const mismatched = fields.filter(([, l, r]) => canonicalJson(l) !== canonicalJson(r)).map(([name]) => name);
    if (mismatched.length > 0) {
      errors.push(`小智任务字段不一致：${task.id}（字段：${mismatched.join(", ")}）`);
    }
    if (hasEmbedding(task.embedding)) {
      if (!hasEmbedding(matched.embedding) || cosine(task.embedding!, matched.embedding!) < 0.999999) {
        errors.push(`小智任务向量不一致：${task.id}`);
      }
    }
  }

  // Deep verification for notices.
  const targetNoticesById = new Map((target.claimNotices ?? []).map((n) => [n.id, n]));
  for (const notice of source.claimNotices ?? []) {
    const matched = targetNoticesById.get(notice.id);
    if (!matched) {
      errors.push(`缺失通知 ID：${notice.id}`);
      continue;
    }
    if (canonicalJson(notice) !== canonicalJson(matched)) {
      errors.push(`通知内容不一致：${notice.id}`);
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
    // Use VACUUM INTO for existing SQLite targets so uncheckpointed WAL frames are preserved in the backup.
    const existingEngine = new SqliteEngine(toPath);
    try {
      existingEngine.backupTo(backupFile);
    } finally {
      existingEngine.close();
    }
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
      deepFieldCheck: true,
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
