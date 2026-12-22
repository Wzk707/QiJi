import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { matchPostedItem, searchMatches } from "../src/lib/ai/discovery";
import { hasEmbedding } from "../src/lib/ai/embedding-vector.mjs";
import { seedItems } from "../src/lib/db/seed";
import { syncSeedEmbeddings } from "../src/lib/db/seed-embeddings";
import type { PostType } from "../src/types/api";

interface EvalCase {
  id: string;
  group: "lost_to_found" | "found_to_lost" | "negative";
  query: string;
  targetType: PostType;
  expectedItemId?: string;
}

const CASES: EvalCase[] = [
  // 5 Lost -> Found positive cases
  { id: "L2F-1", group: "lost_to_found", query: "昨晚在李文正图书馆丢了一把黑色折叠雨伞", targetType: "found", expectedItemId: "demo-found-umbrella" },
  { id: "L2F-2", group: "lost_to_found", query: "午饭后在渭庄食堂掉了白色无线蓝牙耳机", targetType: "found", expectedItemId: "demo-found-earbuds" },
  { id: "L2F-3", group: "lost_to_found", query: "在弘文楼二楼丢了深蓝色带挂绳的校园卡套", targetType: "found", expectedItemId: "demo-found-card" },
  { id: "L2F-4", group: "lost_to_found", query: "图书馆三楼靠窗自习落了一本紫色活页笔记本", targetType: "found", expectedItemId: "demo-found-notebook" },
  { id: "L2F-5", group: "lost_to_found", query: "在东区宿舍取快递掉了银色钥匙串", targetType: "found", expectedItemId: "demo-found-keys" },
  // 3 Found -> Lost bidirectional positive cases
  { id: "F2L-1", group: "found_to_lost", query: "在渭庄大操场看台捡到一顶米白色棒球帽", targetType: "lost", expectedItemId: "demo-lost-cap" },
  { id: "F2L-2", group: "found_to_lost", query: "在东区环境与生物工程学院教室捡到橙色拉链笔袋", targetType: "lost", expectedItemId: "demo-lost-pencilcase" },
  { id: "F2L-3", group: "found_to_lost", query: "在东区宿舍长椅旁捡到一条灰色针织围巾", targetType: "lost", expectedItemId: "demo-lost-scarf" },
  // 4 Negative out-of-inventory / cross-category cases (must reject cleanly)
  { id: "NEG-1", group: "negative", query: "在操场丢了一把木吉他", targetType: "found" },
  { id: "NEG-2", group: "negative", query: "在东区体育馆丢了两支羽毛球拍", targetType: "found" },
  { id: "NEG-3", group: "negative", query: "在南门丢了一台红色平板电脑", targetType: "found" },
  { id: "NEG-4", group: "negative", query: "在林庐食堂丢了一个蓝色双肩书包", targetType: "found" },
];

const CROSS_ITEM_PAIRS: Array<{ sourceId: string; expectedId: string; label: string }> = [
  { sourceId: "demo-lost-umbrella", expectedId: "demo-found-umbrella", label: "黑色折叠伞" },
  { sourceId: "demo-lost-earbuds", expectedId: "demo-found-earbuds", label: "白色蓝牙耳机" },
  { sourceId: "demo-lost-card", expectedId: "demo-found-card", label: "蓝色校园卡套" },
  { sourceId: "demo-lost-notebook", expectedId: "demo-found-notebook", label: "紫色活页本" },
  { sourceId: "demo-lost-cap", expectedId: "demo-found-cap", label: "米白色棒球帽" },
  { sourceId: "demo-lost-keys", expectedId: "demo-found-keys", label: "银色钥匙串" },
];

function percentile(values: number[], ratio: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return Number(sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * ratio) - 1))].toFixed(2));
}

async function main() {
  const jsonOutput = process.argv.includes("--json");
  const liveMode = process.argv.includes("--live");

  // Unless --live is explicitly requested, force offline deterministic evaluation with zero external API calls.
  const prevDashscope = process.env.DASHSCOPE_API_KEY;
  if (!liveMode) delete process.env.DASHSCOPE_API_KEY;

  const offlineCorpus = seedItems();
  const latencies: number[] = [];
  let posTotal = 0;
  let recallAt1 = 0;
  let recallAt3 = 0;
  let mrrSum = 0;
  let negTotal = 0;
  let negRejected = 0;

  const caseRows: Array<{
    id: string;
    group: string;
    expected: string;
    top1: string;
    top1Score: number;
    rank: number | null;
    passed: boolean;
    latencyMs: number;
  }> = [];

  for (const tc of CASES) {
    const start = performance.now();
    const result = await searchMatches(tc.query, undefined, offlineCorpus, tc.targetType);
    const latencyMs = Number((performance.now() - start).toFixed(2));
    latencies.push(latencyMs);

    const top1 = result.matches[0];
    if (tc.expectedItemId) {
      posTotal += 1;
      const rankIdx = result.matches.findIndex((m) => m.item.id === tc.expectedItemId);
      const rank = rankIdx >= 0 ? rankIdx + 1 : null;
      if (rank === 1) recallAt1 += 1;
      if (rank !== null && rank <= 3) recallAt3 += 1;
      if (rank !== null) mrrSum += 1 / rank;
      caseRows.push({
        id: tc.id,
        group: tc.group,
        expected: tc.expectedItemId,
        top1: top1 ? top1.item.id : "(空)",
        top1Score: top1?.score ?? 0,
        rank,
        passed: rank === 1,
        latencyMs,
      });
    } else {
      negTotal += 1;
      const rejected = result.matches.length === 0;
      if (rejected) negRejected += 1;
      caseRows.push({
        id: tc.id,
        group: tc.group,
        expected: "(应过滤/无结果)",
        top1: top1 ? `${top1.item.id} (${top1.score}%)` : "(空)",
        top1Score: top1?.score ?? 0,
        rank: null,
        passed: rejected,
        latencyMs,
      });
    }
  }

  // Mode B: Item-to-Item 768-dim Cached Vector Cross-Match (uses local seed-embeddings.json if present, zero network calls)
  const vectorCorpus = seedItems();
  const seedCache = resolve("data/seed-embeddings.json");
  let vectorModeSummary: {
    available: boolean;
    embeddedCount: number;
    pairsTested: number;
    recallAt1: number;
    mrr: number;
    avgTop1Score: number;
    details: Array<{ label: string; top1: string; score: number; method: string; passed: boolean }>;
  } = { available: false, embeddedCount: 0, pairsTested: 0, recallAt1: 0, mrr: 0, avgTop1Score: 0, details: [] };

  if (existsSync(seedCache)) {
    await syncSeedEmbeddings(seedCache, vectorCorpus);
    const embeddedCount = vectorCorpus.filter((r) => hasEmbedding(r.embedding)).length;
    if (embeddedCount > 0) {
      let vecHits1 = 0;
      let vecMrr = 0;
      let scoreSum = 0;
      const details: typeof vectorModeSummary.details = [];
      for (const pair of CROSS_ITEM_PAIRS) {
        const source = vectorCorpus.find((r) => r.item.id === pair.sourceId);
        if (!source) continue;
        const result = await matchPostedItem(source, vectorCorpus);
        const top1 = result.matches[0];
        const rankIdx = result.matches.findIndex((m) => m.item.id === pair.expectedId);
        const passed = rankIdx === 0;
        if (passed) vecHits1 += 1;
        if (rankIdx >= 0) vecMrr += 1 / (rankIdx + 1);
        scoreSum += top1?.score ?? 0;
        details.push({
          label: pair.label,
          top1: top1?.item.id ?? "(空)",
          score: top1?.score ?? 0,
          method: top1?.method ?? "none",
          passed,
        });
      }
      vectorModeSummary = {
        available: true,
        embeddedCount,
        pairsTested: details.length,
        recallAt1: details.length ? Number((vecHits1 / details.length).toFixed(4)) : 0,
        mrr: details.length ? Number((vecMrr / details.length).toFixed(4)) : 0,
        avgTop1Score: details.length ? Math.round(scoreSum / details.length) : 0,
        details,
      };
    }
  }

  if (prevDashscope !== undefined) process.env.DASHSCOPE_API_KEY = prevDashscope;

  const summary = {
    condition: liveMode ? "live-dashscope" : "offline-deterministic-fallback",
    totalCases: CASES.length,
    positiveCases: posTotal,
    negativeCases: negTotal,
    recallAt1: Number((recallAt1 / posTotal).toFixed(4)),
    recallAt3: Number((recallAt3 / posTotal).toFixed(4)),
    mrr: Number((mrrSum / posTotal).toFixed(4)),
    negativeRejectionRate: Number((negRejected / negTotal).toFixed(4)),
    latencyP50Ms: percentile(latencies, 0.5),
    latencyP95Ms: percentile(latencies, 0.95),
    cases: caseRows,
    cachedVectorCrossMatch: vectorModeSummary,
  };

  if (jsonOutput) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log(`\n=== 智寻校园 AI 检索评估报告（${summary.condition}）===\n`);
    console.log(`| 指标 | 实测结果 |`);
    console.log(`| --- | --- |`);
    console.log(`| 正样本 Recall@1 | ${recallAt1}/${posTotal} (${Math.round(summary.recallAt1 * 100)}%) |`);
    console.log(`| 正样本 Recall@3 | ${recallAt3}/${posTotal} (${Math.round(summary.recallAt3 * 100)}%) |`);
    console.log(`| 正样本 MRR | ${summary.mrr} |`);
    console.log(`| 负样本无关过滤率 | ${negRejected}/${negTotal} (${Math.round(summary.negativeRejectionRate * 100)}%) |`);
    console.log(`| 单次检索耗时 P50 / P95 | ${summary.latencyP50Ms} ms / ${summary.latencyP95Ms} ms |\n`);

    console.log(`| 用例 | 方向 | 期望目标 | Top-1 命中 | 分数 | 结论 |`);
    console.log(`| --- | --- | --- | --- | --- | --- |`);
    for (const row of caseRows) {
      console.log(`| ${row.id} | ${row.group} | ${row.expected} | ${row.top1} | ${row.top1Score}% | ${row.passed ? "PASS" : "FAIL"} |`);
    }

    if (vectorModeSummary.available) {
      console.log(`\n=== 本地 768 维缓存向量双向互配评估（${vectorModeSummary.embeddedCount}/18 向量，零外网调用）===\n`);
      console.log(`- 配对 Recall@1：${Math.round(vectorModeSummary.recallAt1 * 100)}%（${vectorModeSummary.pairsTested}/${vectorModeSummary.pairsTested} 组），MRR：${vectorModeSummary.mrr}，平均 Top-1 分数：${vectorModeSummary.avgTop1Score}%`);
      for (const item of vectorModeSummary.details) {
        console.log(`  - ${item.label} -> ${item.top1}（${item.score}% · ${item.method}）[${item.passed ? "PASS" : "FAIL"}]`);
      }
    }
  }

  if (summary.recallAt1 < 0.85 || summary.negativeRejectionRate < 1) {
    console.error("\n[评估未达标] Recall@1 低于 85% 或负样本过滤率未达 100%。");
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error("[评估脚本异常]", error);
  process.exitCode = 1;
});
