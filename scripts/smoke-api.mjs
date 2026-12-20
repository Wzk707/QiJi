import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, rmdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const directory = await mkdtemp(join(tmpdir(), "campus-smoke-"));
const dataFile = join(directory, "campus.json");
const server = spawn(process.execPath, [
  "node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", "0",
], {
  env: { ...process.env, CAMPUS_DATA_FILE: dataFile, ZHIPU_API_KEY: "", DASHSCOPE_API_KEY: "" },
  stdio: ["ignore", "pipe", "pipe"],
  windowsHide: true,
});

let output = "";
server.stdout.on("data", (chunk) => { output += chunk; });
server.stderr.on("data", (chunk) => { output += chunk; });
const closed = new Promise((resolve) => server.on("close", resolve));

async function address() {
  for (let attempt = 0; attempt < 100; attempt++) {
    const url = output.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
    if (url && output.includes("Ready")) return url;
    if (server.exitCode !== null) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("启动接口测试服务失败，请先执行 npm run build。");
}

function assertPublic(item) {
  assert.equal(typeof item.id, "string");
  assert.equal(typeof item.isDemo, "boolean");
  assert.equal(typeof item.canVerify, "boolean");
  assert.ok(Array.isArray(item.tags));
  for (const field of ["secretHint", "contactInfo", "firstMatchedAt", "embedding"]) {
    assert.equal(Object.hasOwn(item, field), false);
  }
}

try {
  const url = await address();
  async function api(path, { method = "GET", body, status = 200, headers } = {}) {
    const response = await fetch(url + path, {
      method,
      headers: { "Content-Type": "application/json", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const result = await response.json();
    assert.equal(response.status, status, `${method} ${path} ${JSON.stringify(result)}`);
    return result;
  }

  const admin = { method: "POST", headers: { "x-demo-role": "admin" } };
  assert.deepEqual(await api("/api/admin/reset", admin), { reset: true, totalItems: 18 });
  await api("/api/admin/reset", { method: "POST", status: 403 });

  const initial = await api("/api/items");
  assert.equal(initial.total, 18);
  assert.equal(initial.items.length, 18);
  for (const item of initial.items) {
    assertPublic(item);
    assert.equal(item.isDemo, true);
  }
  const filter = new URLSearchParams({
    type: "found", location: "图书馆", category: "生活用品", status: "open", q: "昨天在图书馆丢的黑色伞",
  });
  const filtered = await api("/api/items?" + filter);
  assert.deepEqual(filtered.items.map(({ id }) => id), ["demo-found-umbrella"]);
  await api("/api/items?status=invalid", { status: 400 });

  const fixture = {
    type: "found", title: "自测方格笔袋", description: "教学楼靠窗位置发现。",
    location: "教学楼", category: "书籍文具", tags: ["方格", "笔袋"], color: "蓝色",
    secretHint: "鹅黄色划痕；青色月亮", contactInfo: "模拟交接桌",
  };
  const { item } = await api("/api/items", { method: "POST", body: fixture, status: 201 });
  assertPublic(item);
  assert.equal(item.status, "open");
  assert.equal(item.canVerify, true);
  assert.equal(item.isDemo, false);
  const itemPath = `/api/items/${item.id}`;
  const claimsPath = `/api/claims?itemId=${item.id}`;
  assert.deepEqual((await api(itemPath)).item, item);
  await api("/api/items/missing", { status: 404 });
  await api(itemPath, { method: "PATCH", body: { status: "resolved" }, status: 409 });

  const claim = { itemId: item.id, claimantName: "自测失主", answers: ["鹅黄色划痕", "青色月亮"] };
  const failed = await api("/api/claims", { method: "POST", body: { ...claim, answers: ["鹅黄色划痕"] }, status: 201 });
  assert.equal(failed.passed, false);
  assert.equal(failed.claim.status, "rejected");
  assert.equal((await api(itemPath)).item.status, "open");

  const accepted = await api("/api/claims", { method: "POST", body: claim, status: 201 });
  assert.equal(accepted.passed, true);
  assert.equal(accepted.claim.status, "pending");
  assert.equal((await api("/api/claims", { method: "POST", body: claim })).claim.id, accepted.claim.id);
  const pending = (await api(itemPath)).item;
  assert.equal(pending.status, "verifying");
  assertPublic(pending);
  assert.equal((await api(itemPath, { method: "PATCH", body: { status: "resolved" } })).item.status, "resolved");
  const history = await api(claimsPath);
  assert.equal(history.total, 2);
  assert.equal(history.claims[0].status, "approved");
  assert.equal(Object.hasOwn(history.claims[0], "answers"), false);

  const stats = await api("/api/stats");
  assert.equal(stats.totalItems, 19);
  assert.equal(stats.resolvedCount, 4);
  assert.equal(stats.resolveRate, 4 / 19);
  assert.equal(typeof stats.averageMatchDurationMs, "number");
  assert.equal(Object.values(stats.byLocation).reduce((sum, n) => sum + n, 0), 19);
  assert.equal(Object.values(stats.byCategory).reduce((sum, n) => sum + n, 0), 19);

  const post = (path, body) => api(path, { method: "POST", body });
  const analyzePath = "/api/ai/analyze-image";
  const draft = await post(analyzePath, { description: "在二号食堂捡到一个白色的蓝牙耳机和充电盒" });
  assert.equal(draft.usedMock, true);
  assert.equal(draft.title, "白色蓝牙耳机");
  assert.equal(draft.category, "电子数码");
  assert.equal(draft.color, "白色");
  assert.ok(draft.tags.includes("充电盒"));
  assert.ok(draft.suggestedSecretHint);
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l7kAAAAASUVORK5CYII=";
  const imageDraft = await post(analyzePath, { imageBase64: `data:image/png;base64,${png}` });
  assert.equal(imageDraft.usedMock, true);
  assert.equal(imageDraft.title, "待辨认物品");
  await api(analyzePath, { method: "POST", body: {}, status: 400 });

  const matchPath = "/api/ai/match";
  for (const [source, expectedOrder] of [
    ["demo-lost-umbrella", "found"],
    ["demo-found-umbrella", "lost"],
  ]) {
    const result = await post(matchPath, { itemId: source });
    assert.equal(result.usedMock, true);
    assert.equal(result.matches[0].item.id, `demo-${expectedOrder}-umbrella`);
    assert.ok(result.matches.length <= 5);
    for (const { item: matchedItem, score, reason } of result.matches) {
      assertPublic(matchedItem);
      assert.equal(matchedItem.type, expectedOrder);
      assert.ok(Number.isInteger(score) && score >= 0 && score <= 100);
      assert.match(reason, /[\p{Script=Han}]/u);
    }
  }

  const verifyPath = "/api/ai/verify";
  const itemId = "demo-found-umbrella";
  const questions = await post(verifyPath, { action: "generate", itemId });
  assert.equal(questions.usedMock, true);
  assert.equal(questions.questions.length, 1);
  assert.ok(questions.questions.every((question) => typeof question === "string" && !question.includes("红色五角星")));
  const badCheck = await post(verifyPath, { action: "check", itemId, answers: ["不是红色五角星贴纸"] });
  assert.equal(badCheck.passed, false);
  assert.equal(badCheck.usedMock, true);
  assert.equal(typeof badCheck.feedback, "string");
  assert.equal(Object.hasOwn(badCheck, "contactInfo"), false);
  assert.equal((await api(`/api/items/${itemId}`)).item.status, "open");
  const goodCheck = await post(verifyPath, { action: "check", itemId, answers: ["我记得有一张红色的五角星贴纸"] });
  assert.equal(goodCheck.passed, true);
  assert.equal(goodCheck.usedMock, true);
  assert.equal(goodCheck.itemStatus, "open");
  assert.match(goodCheck.contactInfo, /模拟交接地点/);
  const verifiedItem = (await api(`/api/items/${itemId}`)).item;
  assert.equal(verifiedItem.status, "open");
  assert.equal((await api(`/api/claims?itemId=${itemId}`)).total, 0);
  assertPublic(verifiedItem);

  const cap = "demo-found-cap";
  const finder = { "x-demo-role": "finder" };
  const legacyData = JSON.parse(await readFile(dataFile, "utf8"));
  legacyData.items.find(({ item }) => item.id === cap).item.status = "verifying";
  await writeFile(dataFile, JSON.stringify(legacyData), "utf8");
  assert.equal((await api(`/api/items/${cap}`)).item.status, "open");
  await api(`/api/items/${cap}`, { method: "PATCH", body: { status: "verifying" }, status: 409 });

  const capQuestions = await post(verifyPath, { action: "generate", itemId: cap });
  assert.match(capQuestions.questions[0], /部位/);
  assert.doesNotMatch(capQuestions.questions[0], /黄色|月亮|帽檐/);
  const capCheck = (answer) => post(verifyPath, { action: "check", itemId: cap, answers: [answer] });
  const colorOnly = await capCheck("米白色");
  assert.equal(colorOnly.passed, false);
  assert.match(colorOnly.feedback, /公开.*复核/);
  assert.doesNotMatch(colorOnly.feedback, /黄色|月亮|帽檐/);
  assert.equal(Object.hasOwn(colorOnly, "contactInfo"), false);
  assert.equal((await capCheck("帽沿外面绣了一个黄色的月亮")).passed, false);
  assert.equal((await capCheck("帽沿里面绣了一个黄色的月亮")).passed, true);
  assert.equal((await api(`/api/items/${cap}`)).item.status, "open");

  const evidence = "昨天跑步结束把帽子落在操场的看台，里面有绣上去的小图案。";
  const manual = (id, name, description = evidence, status = 201) => api("/api/claims", {
    method: "POST", status, body: { itemId: id, claimantName: name, method: "manual", evidence: description },
  });
  await manual(cap, "复核甲", "米白色", 400);
  const firstReview = await manual(cap, "复核甲");
  const secondReview = await manual(cap, "复核乙");
  assert.equal(firstReview.passed, false);
  assert.equal(firstReview.claim.method, "manual");
  assert.equal(firstReview.claim.status, "pending");
  assert.equal(Object.hasOwn(firstReview.claim, "evidence"), false);
  assert.equal(Object.hasOwn(firstReview, "contactInfo"), false);
  assert.equal((await manual(cap, "复核甲", evidence, 200)).claim.id, firstReview.claim.id);
  const publicQueue = await api(`/api/claims?itemId=${cap}`);
  assert.equal(publicQueue.total, 2);
  assert.ok(publicQueue.claims.every((claim) => !Object.hasOwn(claim, "evidence")));
  const reviewerQueue = await api(`/api/claims?itemId=${cap}`, { headers: finder });
  assert.equal(reviewerQueue.claims[0].evidence, evidence);
  const firstPath = `/api/claims/${firstReview.claim.id}`;
  const receipt = await api(firstPath);
  assert.equal(receipt.itemStatus, "verifying");
  assert.equal(Object.hasOwn(receipt.claim, "evidence"), false);
  await api(firstPath, { method: "PATCH", body: { action: "reject" }, status: 403 });
  await api(`/api/items/${cap}`, { method: "PATCH", body: { status: "resolved" }, status: 409 });

  const review = (id, action) => api(`/api/claims/${id}`, { method: "PATCH", body: { action }, headers: finder });
  const rejected = await review(firstReview.claim.id, "reject");
  assert.equal(rejected.claim.status, "rejected");
  assert.equal(rejected.item.status, "verifying");
  const thirdReview = await manual(cap, "复核丙");
  const handed = await review(secondReview.claim.id, "confirm");
  assert.equal(handed.claim.status, "approved");
  assert.equal(handed.item.status, "resolved");
  assert.equal((await review(secondReview.claim.id, "confirm")).claim.status, "approved");
  assert.equal((await api(`/api/claims/${thirdReview.claim.id}`)).claim.status, "rejected");
  await manual(cap, "复核丁", evidence, 409);

  for (const clue of [undefined, "米白色"]) {
    const { item: withoutClue } = await api("/api/items", {
      method: "POST", status: 201, body: {
        ...fixture, title: "图书馆测试帽", category: "衣物饰品", color: "", secretHint: clue,
      },
    });
    assert.equal(withoutClue.canVerify, false);
    assert.equal((await api(`/api/items/${withoutClue.id}`)).item.canVerify, false);
    await api(verifyPath, { method: "POST", body: { action: "generate", itemId: withoutClue.id }, status: 409 });
    const fallback = await manual(withoutClue.id, "人工核验");
    assert.equal((await review(fallback.claim.id, "reject")).item.status, "open");
    assert.equal((await api(`/api/claims/${fallback.claim.id}`)).itemStatus, "open");
    const retry = await manual(withoutClue.id, "人工核验");
    assert.notEqual(retry.claim.id, fallback.claim.id);
  }

  const mapped = {
    ...fixture, title: "东区测试笔袋", location: "食堂", campusPlaceId: "east-dining",
    locationDetail: "二楼饮水机旁",
  };
  const { item: mappedItem } = await api("/api/items", { method: "POST", body: mapped, status: 201 });
  const mappedDetail = (await api(`/api/items/${mappedItem.id}`)).item;
  assert.equal(mappedDetail.campusPlaceId, "east-dining");
  assert.equal(mappedDetail.locationDetail, "二楼饮水机旁");
  const campusSearch = new URLSearchParams({ location: "食堂", q: "东区食堂 二楼饮水机" });
  assert.deepEqual((await api("/api/items?" + campusSearch)).items.map(({ id }) => id), [mappedItem.id]);
  await api("/api/items", { method: "POST", body: { ...mapped, location: "操场" }, status: 400 });
  await api("/api/items", { method: "POST", body: { ...mapped, campusPlaceId: "unknown" }, status: 400 });

  const taskId = "1234567890abcdef1234567890abcdef";
  const agentTurn = (message, draft) => post("/api/agent", { id: taskId, message, draft });
  const opening = await agentTurn("我昨天在图书馆丢了把黑伞", { details: {}, asked: [] });
  assert.deepEqual(opening.draft.details, {
    item: "伞", features: "黑色", place: "图书馆", time: "昨天", category: "生活用品",
  });
  assert.equal(opening.draft.pending, "features");
  const started = await agentTurn("伞柄有一个黄色小鸭挂件", opening.draft);
  assert.match(started.task.details.features, /黑色.*小鸭/u);
  assert.match(started.reply, /有新招领会自动比对/u);
  assert.ok(started.task.initial.length > 0);
  const { item: newFound } = await api("/api/items", { method: "POST", status: 201, body: {
    type: "found", title: "黑色雨伞", description: "图书馆捡到，伞柄有黄色小鸭挂件。",
    color: "黑色", tags: ["小鸭挂件"], location: "图书馆", category: "生活用品", contactInfo: "测试保密",
  } });
  const taskPath = "/api/agent?task=" + taskId;
  const taskState = await api(taskPath);
  assert.equal(taskState.updates.length, 1);
  assert.equal(taskState.updates[0].item.id, newFound.id);
  assert.equal(taskState.updates[0].method, "tags");
  assertPublic(taskState.updates[0].item);
  const fastId = "abcdef1234567890abcdef1234567890";
  const partial = await post("/api/agent", {
    id: fastId, message: "我丢了扳手", draft: { details: {}, asked: [] },
  });
  assert.equal(partial.draft.details.item, "扳手");
  const fast = await post("/api/agent", { id: fastId, message: "就这些，开始找", draft: partial.draft });
  assert.equal(fast.task.id, fastId);
  assert.equal(fast.task.initial.length, 0);
  assert.match(fast.reply, /已帮你持续盯着/u);
  assert.equal((await post("/api/agent", {
    id: fastId, message: "就这些，开始找", draft: partial.draft,
  })).task.id, fastId);
  assert.equal(JSON.parse(await readFile(dataFile, "utf8")).agentTasks.length, 2);

  await api("/api/admin/reset", admin);
  await api(taskPath, { status: 404 });
  await api(itemPath, { status: 404 });
  assert.equal((await api("/api/stats")).totalItems, 18);
  console.log("核心业务及无 Key 的 AI 接口自测全部通过。");
} catch (error) {
  console.error(output);
  throw error;
} finally {
  server.kill();
  await closed;
  await rm(dataFile, { force: true });
  await rmdir(directory);
}
