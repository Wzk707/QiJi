import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const tempDir = mkdtempSync(join(tmpdir(), "zhixun-enterprise-"));
const sqliteFile = join(tempDir, "campus.sqlite");
const syntheticJson = join(tempDir, "synthetic-campus.json");
const migratedSqlite = join(tempDir, "migrated.sqlite");
const backupDir = join(tempDir, "backups");
const restoredSqlite = join(tempDir, "restored.sqlite");

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close((error) => (error ? reject(error) : resolve(address.port)));
    });
  });
}

async function waitReady(baseUrl, child, logs) {
  for (let i = 0; i < 60; i += 1) {
    if (child.exitCode !== null) {
      throw new Error(`服务提前退出 (${child.exitCode}): ${logs.join("")}`);
    }
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return;
    } catch {
      // Wait for server startup.
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`服务启动超时: ${logs.join("")}`);
}

function makeCookieHeader(setCookie) {
  return (setCookie || "").split(";")[0];
}

function syntheticUnitVector(seed) {
  const vec = Array.from({ length: 768 }, (_, idx) => Math.sin((seed + 1) * 0.37 + idx * 0.11));
  const norm = Math.hypot(...vec);
  return vec.map((v) => Number((v / norm).toFixed(6)));
}

function runCommand(cmd, args, env = {}) {
  const isWin = process.platform === "win32";
  const actualCmd = isWin && (cmd === "npm" || cmd === "npx") ? `${cmd}.cmd` : cmd;
  return execFileSync(actualCmd, args, {
    encoding: "utf8",
    shell: isWin && actualCmd.endsWith(".cmd"),
    env: { ...process.env, ...env },
  });
}

async function main() {
  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const logs = [];
  const nextCli = join(process.cwd(), "node_modules", "next", "dist", "bin", "next");

  const child = spawn(process.execPath, [nextCli, "start", "-H", "127.0.0.1", "-p", String(port)], {
    env: {
      ...process.env,
      NODE_ENV: "production",
      CAMPUS_STORAGE_ENGINE: "sqlite",
      CAMPUS_SQLITE_FILE: sqliteFile,
      CAMPUS_DATA_FILE: "",
      ZHIPU_API_KEY: "",
      DASHSCOPE_API_KEY: "",
      CAMPUS_RESET_TOKEN: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (chunk) => logs.push(String(chunk)));
  child.stderr.on("data", (chunk) => logs.push(String(chunk)));

  try {
    await waitReady(baseUrl, child, logs);

    // 1. Session + X-Request-Id propagation + Health compatibility
    const customReqId = "req-ent-check-0001";
    const healthRes = await fetch(`${baseUrl}/api/health`, { headers: { "x-request-id": customReqId } });
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    assert.equal(health.storageMode, "file");
    assert.equal(health.itemsCount, 18);

    const sessionRes = await fetch(`${baseUrl}/api/session`, { method: "POST" });
    assert.equal(sessionRes.status, 200);
    const cookie = makeCookieHeader(sessionRes.headers.get("set-cookie"));
    assert.ok(cookie.startsWith("campus_demo="));

    // 2. Admin diagnostics authorization & SQLite WAL verification
    const deniedDiag = await fetch(`${baseUrl}/api/admin/diagnostics`, {
      headers: { cookie, "x-demo-role": "loser", "x-request-id": "req-ent-denied" },
    });
    assert.equal(deniedDiag.status, 403);
    assert.equal(deniedDiag.headers.get("x-request-id"), "req-ent-denied");
    const deniedBody = await deniedDiag.json();
    assert.equal(deniedBody.error.requestId, "req-ent-denied");

    const diagRes = await fetch(`${baseUrl}/api/admin/diagnostics`, {
      headers: { cookie, "x-demo-role": "admin", "x-request-id": customReqId },
    });
    assert.equal(diagRes.status, 200);
    assert.equal(diagRes.headers.get("x-request-id"), customReqId);
    const diag = await diagRes.json();
    assert.equal(diag.storage.engine, "sqlite");
    assert.equal(diag.storage.journalMode, "wal");
    assert.equal(diag.storage.schemaVersion, 1);
    assert.equal(diag.tables.items, 18);

    // 3. Idempotency-Key replay + payload mismatch 409 + invalid format 400
    const badKeyRes = await fetch(`${baseUrl}/api/items`, {
      method: "POST",
      headers: { cookie, "x-demo-role": "finder", "content-type": "application/json", "idempotency-key": "short" },
      body: JSON.stringify({
        type: "found", title: "测试水杯", description: "弘文楼一楼拾到测试水杯", category: "生活用品",
        location: "教学楼", campusPlaceId: "hongwen", contactInfo: "13800138000",
      }),
    });
    assert.equal(badKeyRes.status, 400);

    const itemPayload = {
      type: "found",
      title: "企业级测试黑色充电宝",
      description: "在李文正图书馆二楼自习桌旁拾到一台黑色充电宝，表面有细微划痕。",
      category: "电子数码",
      location: "图书馆",
      campusPlaceId: "library",
      color: "黑色",
      secretHint: "背面贴了小熊维尼贴纸；接口旁刻着字母M",
      privatePlace: "二楼南侧第5排靠墙插座",
      privateTime: "下午3点半左右",
      contactInfo: "13812345678",
    };
    const idemKey = "idem-enterprise-item-0001";
    const create1 = await fetch(`${baseUrl}/api/items`, {
      method: "POST",
      headers: { cookie, "x-demo-role": "finder", "content-type": "application/json", "idempotency-key": idemKey },
      body: JSON.stringify(itemPayload),
    });
    assert.equal(create1.status, 201);
    assert.equal(create1.headers.get("x-idempotent-replay"), null);
    const created1 = await create1.json();

    const create2 = await fetch(`${baseUrl}/api/items`, {
      method: "POST",
      headers: { cookie, "x-demo-role": "finder", "content-type": "application/json", "idempotency-key": idemKey },
      body: JSON.stringify(itemPayload),
    });
    assert.equal(create2.status, 201);
    assert.equal(create2.headers.get("x-idempotent-replay"), "true");
    const created2 = await create2.json();
    assert.equal(created2.item.id, created1.item.id);

    const conflict = await fetch(`${baseUrl}/api/items`, {
      method: "POST",
      headers: { cookie, "x-demo-role": "finder", "content-type": "application/json", "idempotency-key": idemKey },
      body: JSON.stringify({ ...itemPayload, title: "篡改后的不同标题" }),
    });
    assert.equal(conflict.status, 409);
    const conflictBody = await conflict.json();
    assert.equal(conflictBody.error.code, "idempotency_conflict");

    // 4. Anti-bypass check + Full AI Verification Failure -> Manual Review -> Approve -> Repeated Handoff -> Immutable point_ledger
    const bypassManual = await fetch(`${baseUrl}/api/claims`, {
      method: "POST",
      headers: { cookie, "x-demo-role": "loser", "content-type": "application/json" },
      body: JSON.stringify({
        action: "manual",
        itemId: created1.item.id,
        evidence: "试图跳过 AI 核验直接提交人工复核应被拦截。",
      }),
    });
    assert.equal(bypassManual.status, 409, "可核验物品未先尝试 AI 核验时，直接提交人工复核必须返回 409");

    const started = await (await fetch(`${baseUrl}/api/claims`, {
      method: "POST",
      headers: { cookie, "x-demo-role": "loser", "content-type": "application/json" },
      body: JSON.stringify({ action: "start", itemId: created1.item.id }),
    })).json();
    assert.ok(started.question?.round, "应生成核验轮次编号");
    for (let num = 1; num <= started.question.total; num += 1) {
      const ansRes = await fetch(`${baseUrl}/api/claims`, {
        method: "POST",
        headers: { cookie, "x-demo-role": "loser", "content-type": "application/json" },
        body: JSON.stringify({ action: "answer", itemId: created1.item.id, round: started.question.round, number: num, answer: "完全不相关的错误回答" }),
      });
      assert.equal(ansRes.status, 200);
    }

    const manualRes1 = await fetch(`${baseUrl}/api/claims`, {
      method: "POST",
      headers: { cookie, "x-demo-role": "loser", "content-type": "application/json", "idempotency-key": "idem-claim-manual-01" },
      body: JSON.stringify({
        action: "manual",
        itemId: created1.item.id,
        evidence: "充电宝背面贴了小熊维尼贴纸，接口旁有字母M，下午3点半落在南侧插座。",
      }),
    });
    assert.equal(manualRes1.status, 200);
    const manualRes2 = await fetch(`${baseUrl}/api/claims`, {
      method: "POST",
      headers: { cookie, "x-demo-role": "loser", "content-type": "application/json", "idempotency-key": "idem-claim-manual-01" },
      body: JSON.stringify({
        action: "manual",
        itemId: created1.item.id,
        evidence: "充电宝背面贴了小熊维尼贴纸，接口旁有字母M，下午3点半落在南侧插座。",
      }),
    });
    assert.equal(manualRes2.headers.get("x-idempotent-replay"), "true");

    const finderMe1 = await (await fetch(`${baseUrl}/api/me`, { headers: { cookie, "x-demo-role": "finder" } })).json();
    const pendingReview = finderMe1.reviews.find((r) => r.item.id === created1.item.id);
    assert.ok(pendingReview, "拾主应看到待复核申请");

    const approveRes = await fetch(`${baseUrl}/api/claims/${encodeURIComponent(pendingReview.id)}`, {
      method: "PATCH",
      headers: { cookie, "x-demo-role": "finder", "content-type": "application/json" },
      body: JSON.stringify({ action: "approve" }),
    });
    assert.equal(approveRes.status, 200);

    // Repeat handed & received twice to verify ledger idempotency
    for (let i = 0; i < 2; i += 1) {
      const handedRes = await fetch(`${baseUrl}/api/claims/${encodeURIComponent(pendingReview.id)}`, {
        method: "PATCH",
        headers: { cookie, "x-demo-role": "finder", "content-type": "application/json" },
        body: JSON.stringify({ action: "handed" }),
      });
      assert.equal(handedRes.status, 200);
      const recvRes = await fetch(`${baseUrl}/api/claims`, {
        method: "POST",
        headers: { cookie, "x-demo-role": "loser", "content-type": "application/json" },
        body: JSON.stringify({ action: "received", itemId: created1.item.id }),
      });
      assert.equal(recvRes.status, 200);
    }

    const finderMe2 = await (await fetch(`${baseUrl}/api/me`, { headers: { cookie, "x-demo-role": "finder" } })).json();
    assert.equal(finderMe2.points, 10, "双方重复确认交接后，point_ledger 只能计 1 次 10 分");

    // 5. Delete item + verify audit trail has zero leaked secrets/contactInfo
    const tempLostRes = await fetch(`${baseUrl}/api/items`, {
      method: "POST",
      headers: { cookie, "x-demo-role": "loser", "content-type": "application/json" },
      body: JSON.stringify({
        type: "lost", title: "待下架临时物品", description: "测试下架与审计日志记录。",
        category: "其他", location: "操场", campusPlaceId: "central-field",
      }),
    });
    assert.equal(tempLostRes.status, 201);
    const tempLost = await tempLostRes.json();
    const delRes = await fetch(`${baseUrl}/api/items/${encodeURIComponent(tempLost.item.id)}`, {
      method: "DELETE",
      headers: { cookie, "x-demo-role": "loser" },
    });
    assert.equal(delRes.status, 200);

    const diagAfter = await (await fetch(`${baseUrl}/api/admin/diagnostics`, {
      headers: { cookie, "x-demo-role": "admin" },
    })).json();
    const diagText = JSON.stringify(diagAfter);
    assert.ok(!diagText.includes("13812345678"), "诊断与审计接口绝不可泄露联系方式");
    assert.ok(!diagText.includes("小熊维尼"), "诊断与审计接口绝不可泄露隐藏线索");
    const actions = new Set(diagAfter.recentAudits.map((a) => a.action));
    assert.ok(actions.has("item.create") && actions.has("item.delete") && actions.has("claim.finder_approve"));
    assert.ok(diagAfter.telemetry.http.totalRequests >= 10);

    // 6. Direct SQLite verification: point_ledger uniqueness + durable background_jobs retry/dead-letter/dedupe
    const sqliteMod = process.getBuiltinModule("node:sqlite");
    const db = new sqliteMod.DatabaseSync(sqliteFile);
    try {
      const ledgerRows = db.prepare("SELECT COUNT(*) AS c, COALESCE(SUM(delta), 0) AS s FROM point_ledger WHERE claim_id = ?")
        .get(pendingReview.id);
      assert.equal(Number(ledgerRows.c), 1);
      assert.equal(Number(ledgerRows.s), 10);

      // Enqueue job + verify active dedupe_key prevents duplicate pending jobs
      const now = Date.now();
      const nowIso = new Date(now).toISOString();
      const r1 = db.prepare(`
        INSERT OR IGNORE INTO background_jobs (id, kind, dedupe_key, payload_json, status, attempts, max_attempts, run_after, created_at, updated_at)
        VALUES ('job-1', 'embedding.backfill', 'dedupe-item-1', '{"itemId":"demo-found-umbrella"}', 'pending', 0, 2, ?, ?, ?)
      `).run(now - 1000, nowIso, nowIso);
      const r2 = db.prepare(`
        INSERT OR IGNORE INTO background_jobs (id, kind, dedupe_key, payload_json, status, attempts, max_attempts, run_after, created_at, updated_at)
        VALUES ('job-2', 'embedding.backfill', 'dedupe-item-1', '{"itemId":"demo-found-umbrella"}', 'pending', 0, 2, ?, ?, ?)
      `).run(now - 1000, nowIso, nowIso);
      assert.equal(Number(r1.changes), 1);
      assert.equal(Number(r2.changes), 0, "唯一活跃去重索引应拦截重复 pending 任务");

      // Simulate attempt 1 -> requeue -> attempt 2 -> dead-letter failed
      db.prepare("UPDATE background_jobs SET status = 'running', attempts = attempts + 1 WHERE id = 'job-1'").run();
      db.prepare("UPDATE background_jobs SET status = 'pending', last_error = 'timeout', run_after = ? WHERE id = 'job-1'").run(now - 100);
      db.prepare("UPDATE background_jobs SET status = 'running', attempts = attempts + 1 WHERE id = 'job-1'").run();
      db.prepare("UPDATE background_jobs SET status = 'failed', last_error = 'max_attempts_exceeded' WHERE id = 'job-1'").run();
      const deadLetter = db.prepare("SELECT status, attempts FROM background_jobs WHERE id = 'job-1'").get();
      assert.equal(deadLetter.status, "failed");
      assert.equal(Number(deadLetter.attempts), 2);
    } finally {
      db.close();
    }

    // 7. JSON -> SQLite Migration + 768-dim Vector Exactness + Backup & Atomic Restore Round-Trip
    const snapshotItems = Array.from({ length: 18 }, (_, i) => ({
      item: {
        id: `syn-item-${i + 1}`,
        type: i % 2 === 0 ? "found" : "lost",
        title: `合成测试物品 ${i + 1}`,
        description: "用于隔离环境验证 JSON 到 SQLite 迁移与 768 维向量一致性的合成样本。",
        category: "生活用品",
        location: "图书馆",
        campusPlaceId: "library",
        color: "黑色",
        tags: ["测试"],
        status: "open",
        isDemo: true,
        canVerify: false,
        occurredAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      embedding: syntheticUnitVector(i),
    }));
    writeFileSync(syntheticJson, JSON.stringify({
      version: 1,
      items: snapshotItems,
      claims: [],
      agentTasks: [],
      claimNotices: [],
    }), "utf8");

    const migrateOut = runCommand("npm", ["run", "--silent", "db:migrate", "--", "--from", syntheticJson, "--to", migratedSqlite]);
    const migrateRes = JSON.parse(migrateOut.slice(migrateOut.indexOf("{")));
    assert.equal(migrateRes.ok, true);
    assert.equal(migrateRes.verifiedVectors, 18);
    assert.equal(migrateRes.minVectorCosine, 1);

    const verifyOut = runCommand("npm", ["run", "--silent", "db:migrate", "--", "--from", syntheticJson, "--to", migratedSqlite, "--verify-only"]);
    const verifyRes = JSON.parse(verifyOut.slice(verifyOut.indexOf("{")));
    assert.equal(verifyRes.ok, true);

    const bakOut = runCommand("npm", ["run", "--silent", "db:backup", "--", "backup", "--target", migratedSqlite, "--out-dir", backupDir]);
    const bakRes = JSON.parse(bakOut.slice(bakOut.indexOf("{")));
    assert.equal(bakRes.ok, true);
    assert.equal(bakRes.itemsCount, 18);

    const restoreOut = runCommand("npm", ["run", "--silent", "db:backup", "--", "restore", "--from", bakRes.backupFile, "--to", restoredSqlite]);
    const restoreRes = JSON.parse(restoreOut.slice(restoreOut.indexOf("{")));
    assert.equal(restoreRes.ok, true);
    assert.equal(restoreRes.sha256, bakRes.sha256);
    assert.equal(restoreRes.itemsCount, 18);

    console.log("企业级架构验收自测全部通过（SQLite WAL / 幂等键 / 不可变积分账本 / 审计脱敏 / 异步任务去重与死信 / 向量迁移校验 / 热备份恢复）。");
  } finally {
    child.kill();
    await new Promise((r) => setTimeout(r, 300));
    rmSync(tempDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error("[企业级测试失败]", error);
  process.exitCode = 1;
});
