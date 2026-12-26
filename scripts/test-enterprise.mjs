import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const tempDir = mkdtempSync(join(tmpdir(), "zhixun-enterprise-"));
const sqliteFile = join(tempDir, "campus.sqlite");
const syntheticJson = join(tempDir, "synthetic-campus.json");
const mutatedJson = join(tempDir, "mutated-campus.json");
const migratedSqlite = join(tempDir, "migrated.sqlite");
const walTargetSqlite = join(tempDir, "wal-target.sqlite");
const backupDir = join(tempDir, "backups");
const restoredSqlite = join(tempDir, "restored.sqlite");
const multiProcSqlite = join(tempDir, "multiproc.sqlite");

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

const tsxArgs = ["--conditions=react-server", "--import", "tsx"];
const migrateScript = join(process.cwd(), "scripts", "migrate-json-to-sqlite.ts");
const backupScript = join(process.cwd(), "scripts", "db-backup.mjs");

function runNode(args, env = {}) {
  return execFileSync(process.execPath, args, {
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
}

function runNodeAllowFail(args, env = {}) {
  return spawnSync(process.execPath, args, {
    encoding: "utf8",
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
    assert.equal(healthRes.headers.get("x-request-id"), customReqId);
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    assert.equal(health.storageMode, "file");
    assert.equal(health.itemsCount, 14);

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
    assert.equal(diag.storage.schemaVersion, 9);
    assert.equal(diag.tables.items, 14);

    // 3. Idempotency-Key: invalid format + CONCURRENT race (Promise.all) + sequential replay + 409 conflict
    const badKeyRes = await fetch(`${baseUrl}/api/items`, {
      method: "POST",
      headers: { cookie, "x-demo-role": "finder", "content-type": "application/json", "idempotency-key": "short" },
      body: JSON.stringify({
        type: "found", title: "测试单车", description: "弘文楼一楼发现长期停放测试单车", category: "通勤车",
        location: "教学楼", campusPlaceId: "hongwen", contactInfo: "13800138000",
      }),
    });
    assert.equal(badKeyRes.status, 400);

    const itemPayload = {
      type: "found",
      title: "企业级测试黑色山地车",
      description: "在李文正图书馆东侧停放区发现一辆哑光黑色山地车，后货架有细微划痕。",
      category: "山地车",
      location: "图书馆",
      campusPlaceId: "library",
      color: "黑色",
      secretHint: "车架号后四位 9024；车座底部贴着荧光绿贴纸",
      privatePlace: "图书馆东侧车棚第二排靠墙立柱",
      privateTime: "下午3点半左右",
      contactInfo: "13812345678",
    };

    // 3a. Concurrent duplicate requests with identical Idempotency-Key must produce ONLY 1 item!
    const concurrentKey = "idem-concurrent-item-0001";
    const [conc1, conc2] = await Promise.all([
      fetch(`${baseUrl}/api/items`, {
        method: "POST",
        headers: { cookie, "x-demo-role": "finder", "content-type": "application/json", "idempotency-key": concurrentKey },
        body: JSON.stringify(itemPayload),
      }),
      fetch(`${baseUrl}/api/items`, {
        method: "POST",
        headers: { cookie, "x-demo-role": "finder", "content-type": "application/json", "idempotency-key": concurrentKey },
        body: JSON.stringify(itemPayload),
      }),
    ]);
    assert.equal(conc1.status, 201);
    assert.equal(conc2.status, 201);
    const created1 = await conc1.json();
    const created2 = await conc2.json();
    assert.equal(created2.item.id, created1.item.id, "并发重复提交同一幂等键必须返回同一个物品 ID");
    const replays = [conc1.headers.get("x-idempotent-replay"), conc2.headers.get("x-idempotent-replay")];
    assert.ok(replays.includes("true"), "并发重复请求中必须有一次命中幂等重放标记");

    const countAfterConcurrent = (await (await fetch(`${baseUrl}/api/health`)).json()).itemsCount;
    assert.equal(countAfterConcurrent, 15, "并发双提交后数据库物品数只能增加 1 条（14 -> 15）");

    // 3b. Sequential replay & payload conflict 409
    const seqReplay = await fetch(`${baseUrl}/api/items`, {
      method: "POST",
      headers: { cookie, "x-demo-role": "finder", "content-type": "application/json", "idempotency-key": concurrentKey },
      body: JSON.stringify(itemPayload),
    });
    assert.equal(seqReplay.status, 201);
    assert.equal(seqReplay.headers.get("x-idempotent-replay"), "true");
    assert.equal((await seqReplay.json()).item.id, created1.item.id);

    const conflict = await fetch(`${baseUrl}/api/items`, {
      method: "POST",
      headers: { cookie, "x-demo-role": "finder", "content-type": "application/json", "idempotency-key": concurrentKey },
      body: JSON.stringify({ ...itemPayload, title: "篡改后的不同标题" }),
    });
    assert.equal(conflict.status, 409);
    assert.equal((await conflict.json()).error.code, "idempotency_conflict");

    // 3c. Modifying private fields (contactInfo / secretHint) with the same Idempotency-Key MUST also return 409!
    const privateContactConflict = await fetch(`${baseUrl}/api/items`, {
      method: "POST",
      headers: { cookie, "x-demo-role": "finder", "content-type": "application/json", "idempotency-key": concurrentKey },
      body: JSON.stringify({ ...itemPayload, contactInfo: "13899990000" }),
    });
    assert.equal(privateContactConflict.status, 409, "修改联系方式后复用同一幂等键必须返回 409");
    const privateHintConflict = await fetch(`${baseUrl}/api/items`, {
      method: "POST",
      headers: { cookie, "x-demo-role": "finder", "content-type": "application/json", "idempotency-key": concurrentKey },
      body: JSON.stringify({ ...itemPayload, secretHint: "篡改后的不同隐藏线索" }),
    });
    assert.equal(privateHintConflict.status, 409, "修改隐藏线索后复用同一幂等键必须返回 409");

    // 4. The former AI decision endpoint must not create or approve an application.
    for (const action of ["start", "answer"]) {
      const oldAction = await fetch(`${baseUrl}/api/claims`, {
        method: "POST",
        headers: { cookie, "x-demo-role": "loser", "content-type": "application/json" },
        body: JSON.stringify({ action, itemId: created1.item.id }),
      });
      assert.equal(oldAction.status, 400);
    }

    const manualRes1 = await fetch(`${baseUrl}/api/claims`, {
      method: "POST",
      headers: { cookie, "x-demo-role": "loser", "content-type": "application/json", "idempotency-key": "idem-claim-manual-01" },
      body: JSON.stringify({
        action: "submit",
        contactInfo: "EnterpriseOwner251",
        itemId: created1.item.id,
        evidence: "车架号后四位 9024，车座底部贴着荧光绿贴纸，下午3点半在图书馆东侧车棚停放。",
      }),
    });
    assert.equal(manualRes1.status, 200);
    const manualRes2 = await fetch(`${baseUrl}/api/claims`, {
      method: "POST",
      headers: { cookie, "x-demo-role": "loser", "content-type": "application/json", "idempotency-key": "idem-claim-manual-01" },
      body: JSON.stringify({
        action: "submit",
        contactInfo: "EnterpriseOwner251",
        itemId: created1.item.id,
        evidence: "车架号后四位 9024，车座底部贴着荧光绿贴纸，下午3点半在图书馆东侧车棚停放。",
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

    const approvedClaim = await (await fetch(`${baseUrl}/api/claims?itemId=${created1.item.id}`, {
      headers: { cookie, "x-demo-role": "loser" },
    })).json();
    assert.equal(approvedClaim.handoffCode, undefined, "新流程不再生成四位交接码");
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
        type: "lost", title: "待下架临时车辆", description: "测试下架与审计日志记录。",
        category: "通勤车", location: "操场", campusPlaceId: "central-field",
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
    assert.ok(!diagText.includes("9024"), "诊断与审计接口绝不可泄露隐藏线索");
    const actions = new Set(diagAfter.recentAudits.map((a) => a.action));
    assert.ok(actions.has("item.create") && actions.has("item.delete") && actions.has("claim.finder_approve"));

    // 6. Live Background Job Worker Auto-Execution + Dedupe + Dead-Letter Verification
    const sqliteMod = process.getBuiltinModule("node:sqlite");
    const db = new sqliteMod.DatabaseSync(sqliteFile);
    try {
      const ledgerRows = db.prepare("SELECT COUNT(*) AS c, COALESCE(SUM(delta), 0) AS s FROM point_ledger WHERE claim_id = ?")
        .get(pendingReview.id);
      assert.equal(Number(ledgerRows.c), 1);
      assert.equal(Number(ledgerRows.s), 10);

      // Insert a due job for a deleted/non-existent item (handler returns cleanly -> worker marks completed!)
      // plus verify active dedupe_key prevents duplicate pending jobs
      const now = Date.now();
      const nowIso = new Date(now).toISOString();
      const r1 = db.prepare(`
        INSERT OR IGNORE INTO background_jobs (id, kind, dedupe_key, payload_json, status, attempts, max_attempts, run_after, created_at, updated_at)
        VALUES ('job-auto-1', 'embedding.backfill', 'dedupe-auto-1', '{"itemId":"non-existent-item"}', 'pending', 0, 2, ?, ?, ?)
      `).run(now - 1000, nowIso, nowIso);
      const r2 = db.prepare(`
        INSERT OR IGNORE INTO background_jobs (id, kind, dedupe_key, payload_json, status, attempts, max_attempts, run_after, created_at, updated_at)
        VALUES ('job-auto-2', 'embedding.backfill', 'dedupe-auto-1', '{"itemId":"non-existent-item"}', 'pending', 0, 2, ?, ?, ?)
      `).run(now - 1000, nowIso, nowIso);
      assert.equal(Number(r1.changes), 1);
      assert.equal(Number(r2.changes), 0, "唯一活跃去重索引应拦截重复 pending 任务");

      // Also insert a failing job (max_attempts=1) so worker auto-transitions it to dead-letter 'failed'
      db.prepare(`
        INSERT INTO background_jobs (id, kind, dedupe_key, payload_json, status, attempts, max_attempts, run_after, created_at, updated_at)
        VALUES ('job-dead-1', 'unsupported.kind', 'dedupe-dead-1', '{}', 'pending', 0, 1, ?, ?, ?)
      `).run(now - 1000, nowIso, nowIso);
    } finally {
      db.close();
    }

    // Trigger worker check via live server and wait up to 2.5s for automatic drain
    await fetch(`${baseUrl}/api/health`);
    let jobAutoStatus = "pending";
    let jobDeadStatus = "pending";
    for (let i = 0; i < 20; i += 1) {
      await new Promise((r) => setTimeout(r, 150));
      const checkDb = new sqliteMod.DatabaseSync(sqliteFile);
      try {
        jobAutoStatus = checkDb.prepare("SELECT status FROM background_jobs WHERE id = 'job-auto-1'").get()?.status;
        jobDeadStatus = checkDb.prepare("SELECT status FROM background_jobs WHERE id = 'job-dead-1'").get()?.status;
      } finally {
        checkDb.close();
      }
      if (jobAutoStatus === "completed" && jobDeadStatus === "failed") break;
    }
    assert.equal(jobAutoStatus, "completed", "后台 Worker 应自动消费到期补偿任务并置为 completed");
    assert.equal(jobDeadStatus, "failed", "超过最大重试次数的异常任务应由后台 Worker 自动转入死信 failed 状态");

    // 7. Rollback Switch Precedence: CAMPUS_STORAGE_ENGINE=json MUST override CAMPUS_SQLITE_FILE!
    const rollbackPort = await freePort();
    const rollbackJson = join(tempDir, "rollback-campus.json");
    const rollbackLogs = [];
    const rollbackChild = spawn(process.execPath, [nextCli, "start", "-H", "127.0.0.1", "-p", String(rollbackPort)], {
      env: {
        ...process.env,
        NODE_ENV: "production",
        CAMPUS_STORAGE_ENGINE: "json",
        CAMPUS_SQLITE_FILE: sqliteFile,
        CAMPUS_DATA_FILE: rollbackJson,
        ZHIPU_API_KEY: "",
        DASHSCOPE_API_KEY: "",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    rollbackChild.stdout.on("data", (chunk) => rollbackLogs.push(String(chunk)));
    rollbackChild.stderr.on("data", (chunk) => rollbackLogs.push(String(chunk)));
    try {
      const rbUrl = `http://127.0.0.1:${rollbackPort}`;
      await waitReady(rbUrl, rollbackChild, rollbackLogs);
      const rbSession = makeCookieHeader((await fetch(`${rbUrl}/api/session`, { method: "POST" })).headers.get("set-cookie"));
      const rbDiag = await (await fetch(`${rbUrl}/api/admin/diagnostics`, {
        headers: { cookie: rbSession, "x-demo-role": "admin" },
      })).json();
      assert.equal(rbDiag.storage.engine, "json", "显式设置 CAMPUS_STORAGE_ENGINE=json 时必须忽略 CAMPUS_SQLITE_FILE 并回退到 json 引擎");
    } finally {
      rollbackChild.kill();
      await new Promise((r) => setTimeout(r, 250));
    }

    // 8. JSON -> SQLite Migration + Deep Field Verification (catching mutated title & contactInfo without leaking secrets)
    const snapshotItems = Array.from({ length: 18 }, (_, i) => ({
      item: {
        id: `syn-item-${i + 1}`,
        type: i % 2 === 0 ? "found" : "lost",
        title: `合成测试车辆 ${i + 1}`,
        description: "用于隔离环境验证 JSON 到 SQLite 迁移与 768 维向量一致性的合成样本。",
        category: "通勤车",
        location: "图书馆",
        campusPlaceId: "library",
        color: "黑色",
        tags: ["测试"],
        status: "open",
        isDemo: true,
        canVerify: i === 0,
        occurredAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      contactInfo: i === 0 ? "13988887777" : undefined,
      secretHint: i === 0 ? "底部有银色编号" : undefined,
      embedding: syntheticUnitVector(i),
    }));
    const sourcePayload = {
      version: 1,
      items: snapshotItems,
      claims: [{
        id: "syn-claim-1",
        itemId: "syn-item-1",
        claimantName: "测试失主",
        passed: false,
        status: "pending",
        method: "manual",
        evidence: "底部有银色编号",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }],
      agentTasks: [],
      claimNotices: [],
    };
    writeFileSync(syntheticJson, JSON.stringify(sourcePayload), "utf8");

    const migrateOut = runNode([...tsxArgs, migrateScript, "--from", syntheticJson, "--to", migratedSqlite]);
    const migrateRes = JSON.parse(migrateOut.slice(migrateOut.indexOf("{")));
    assert.equal(migrateRes.ok, true);
    assert.equal(migrateRes.deepFieldCheck, true);
    assert.equal(migrateRes.verifiedVectors, 18);
    assert.equal(migrateRes.minVectorCosine, 1);

    const verifyOut = runNode([...tsxArgs, migrateScript, "--from", syntheticJson, "--to", migratedSqlite, "--verify-only"]);
    const verifyRes = JSON.parse(verifyOut.slice(verifyOut.indexOf("{")));
    assert.equal(verifyRes.ok, true);

    // Mutate title, contactInfo, and claim status in source -> --verify-only MUST fail and report field names without leaking phone number!
    const mutated = structuredClone(sourcePayload);
    mutated.items[0].item.title = "被篡改的物品标题";
    mutated.items[0].contactInfo = "13900001111";
    mutated.claims[0].status = "approved";
    writeFileSync(mutatedJson, JSON.stringify(mutated), "utf8");

    const failVerify = runNodeAllowFail([...tsxArgs, migrateScript, "--from", mutatedJson, "--to", migratedSqlite, "--verify-only"]);
    assert.notEqual(failVerify.status, 0, "源数据业务字段被修改后 --verify-only 必须返回非零退出码");
    const failJson = JSON.parse(failVerify.stdout.slice(failVerify.stdout.indexOf("{")));
    assert.equal(failJson.ok, false);
    assert.ok(failVerify.stdout.includes("title") && failVerify.stdout.includes("contactInfo") && failVerify.stdout.includes("status"));
    assert.ok(!failVerify.stdout.includes("13900001111") && !failVerify.stdout.includes("13988887777"), "迁移校验报错绝不可打印联系方式明文");

    // 9. WAL-Safe Online Hot Backup & Pre-Restore Backup (uncheckpointed WAL row must NOT be lost!)
    const bakOut = runNode([backupScript, "backup", "--target", migratedSqlite, "--out-dir", backupDir]);
    const bakRes = JSON.parse(bakOut.slice(bakOut.indexOf("{")));
    assert.equal(bakRes.ok, true);
    assert.equal(bakRes.itemsCount, 18);

    // Backup must follow the service's engine setting, even with both paths configured.
    const backupEnv = { CAMPUS_STORAGE_ENGINE: "json", CAMPUS_DATA_FILE: syntheticJson, CAMPUS_SQLITE_FILE: migratedSqlite, VERCEL: "" };
    const jsonDefault = JSON.parse(runNode([backupScript, "backup", "--out-dir", backupDir], backupEnv));
    assert.equal(jsonDefault.format, "json", "显式 JSON 回滚后必须备份 JSON，而非残留 SQLite 文件");
    assert.equal(jsonDefault.itemsCount, sourcePayload.items.length);
    const sqliteDefault = JSON.parse(runNode([backupScript, "backup", "--out-dir", backupDir], { ...backupEnv, CAMPUS_STORAGE_ENGINE: "sqlite" }));
    assert.equal(sqliteDefault.format, "sqlite", "显式 SQLite 模式必须备份 SQLite");
    assert.equal(sqliteDefault.itemsCount, 18);
    const missingTarget = runNodeAllowFail([backupScript, "backup", "--out-dir", backupDir], {
      ...backupEnv, CAMPUS_DATA_FILE: join(tempDir, "missing.json"),
    });
    assert.notEqual(missingTarget.status, 0, "活动数据文件不存在时不得悄悄备份另一个库");
    const unsafeRestore = runNodeAllowFail([backupScript, "restore", "--from", bakRes.backupFile, "--to", walTargetSqlite]);
    assert.notEqual(unsafeRestore.status, 0, "未确认停服时不得恢复数据库");

    // Create a WAL-mode target DB with 18 items, keep writer OPEN with autocheckpoint=0 so 19th item lives ONLY in -wal!
    runNode([backupScript, "restore", "--offline-confirmed", "--from", bakRes.backupFile, "--to", walTargetSqlite]);
    const walDb = new sqliteMod.DatabaseSync(walTargetSqlite);
    try {
      walDb.exec("PRAGMA journal_mode = WAL;");
      walDb.exec("PRAGMA wal_autocheckpoint = 0;");
      const nowIso = new Date().toISOString();
      walDb.prepare(`
        INSERT INTO items (id, type, title, category, location, color, tags_json, description, status, is_demo, can_verify, occurred_at, created_at, updated_at)
        VALUES ('wal-only-item-19', 'found', '仅存于WAL的新物品', '其他', '图书馆', '白色', '[]', '测试WAL未checkpoint时热备份是否保留', 'open', 0, 0, ?, ?, ?)
      `).run(nowIso, nowIso, nowIso);
      // Run hot online backup WHILE writer connection holds uncheckpointed WAL frames!
      const hotWalBakOut = runNode([backupScript, "backup", "--target", walTargetSqlite, "--out-dir", backupDir]);
      const hotWalBakRes = JSON.parse(hotWalBakOut.slice(hotWalBakOut.indexOf("{")));
      assert.equal(hotWalBakRes.ok, true);
      assert.equal(hotWalBakRes.itemsCount, 19, "运行中在线热备必须通过 VACUUM INTO 捕获未落盘 WAL 中的第 19 条记录");
    } finally {
      // Stop writer before offline restore, then verify pre-restore backup also captures all 19 records via VACUUM INTO.
      walDb.close();
    }

    const restoreWalOut = runNode([backupScript, "restore", "--offline-confirmed", "--from", bakRes.backupFile, "--to", walTargetSqlite]);
    const restoreWalRes = JSON.parse(restoreWalOut.slice(restoreWalOut.indexOf("{")));
    assert.equal(restoreWalRes.ok, true);
    assert.equal(restoreWalRes.preRestoreItemsCount, 19, "恢复前备份必须包含原有 19 条记录");
    assert.equal(restoreWalRes.itemsCount, 18);

    const restoreOut = runNode([backupScript, "restore", "--offline-confirmed", "--from", bakRes.backupFile, "--to", restoredSqlite]);
    const restoreRes = JSON.parse(restoreOut.slice(restoreOut.indexOf("{")));
    assert.equal(restoreRes.ok, true);
    assert.equal(restoreRes.sha256, bakRes.sha256);
    assert.equal(restoreRes.itemsCount, 18);

    // 10. Multi-Process Concurrent SQLite Transaction Safety (2 independent Node processes writing simultaneously -> 0 lost updates!)
    const storeImportPath = join(process.cwd(), "src", "lib", "db", "store.ts").replace(/\\/g, "/");
    const workerCode = `
      import { updateDatabase } from "${storeImportPath}";
      async function run() {
        const tag = process.env.WORKER_TAG;
        await updateDatabase((db) => {
          const now = new Date().toISOString();
          db.items.push({
            item: {
              id: "mp-item-" + tag,
              type: "lost",
              title: "多进程并发写入测试-" + tag,
              description: "验证 BEGIN IMMEDIATE 跨进程读改写锁防止覆盖丢数据。",
              category: "其他",
              location: "图书馆",
              color: "",
              tags: [],
              status: "open",
              isDemo: false,
              canVerify: false,
              occurredAt: now,
              createdAt: now,
              updatedAt: now,
            },
          });
        });
      }
      run().catch((err) => { console.error(err); process.exit(1); });
    `;
    const workerScript = join(tempDir, "mp-worker.ts");
    writeFileSync(workerScript, workerCode, "utf8");

    // Pre-initialize multiProcSqlite cleanly first
    runNode([backupScript, "restore", "--offline-confirmed", "--from", bakRes.backupFile, "--to", multiProcSqlite]);

    await Promise.all(["A", "B"].map((tag) => new Promise((resolve, reject) => {
      const p = spawn(process.execPath, [...tsxArgs, workerScript], {
        env: {
          ...process.env,
          CAMPUS_STORAGE_ENGINE: "sqlite",
          CAMPUS_SQLITE_FILE: multiProcSqlite,
          CAMPUS_DATA_FILE: "",
          WORKER_TAG: tag,
        },
        stdio: ["ignore", "pipe", "pipe"],
      });
      let errOut = "";
      p.stderr.on("data", (d) => { errOut += String(d); });
      p.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`Worker ${tag} failed (${code}): ${errOut}`))));
    })));

    const mpDb = new sqliteMod.DatabaseSync(multiProcSqlite);
    try {
      const ids = new Set(mpDb.prepare("SELECT id FROM items WHERE id LIKE 'mp-item-%'").all().map((r) => r.id));
      assert.ok(ids.has("mp-item-A") && ids.has("mp-item-B"), "两个独立进程并发写入后两条记录必须同时保留，零覆盖丢失");
    } finally {
      mpDb.close();
    }

    // 11. Multi-Process Concurrent Idempotency: 2 independent Next.js servers sharing sqliteFile receive same Idempotency-Key simultaneously!
    const peerPort = await freePort();
    const peerLogs = [];
    const peerChild = spawn(process.execPath, [nextCli, "start", "-H", "127.0.0.1", "-p", String(peerPort)], {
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
    peerChild.stdout.on("data", (chunk) => peerLogs.push(String(chunk)));
    peerChild.stderr.on("data", (chunk) => peerLogs.push(String(chunk)));
    try {
      const peerUrl = `http://127.0.0.1:${peerPort}`;
      await waitReady(peerUrl, peerChild, peerLogs);
      const beforeCrossProc = (await (await fetch(`${baseUrl}/api/health`)).json()).itemsCount;
      const crossKey = "idem-cross-process-0001";
      const crossPayload = {
        type: "found",
        title: "跨进程幂等测试银色公路车",
        description: "用于验证两个独立服务进程同时收到同一幂等键时仅执行一次。",
        category: "公路车",
        location: "教学楼",
        campusPlaceId: "hongwen",
        contactInfo: "13700001111",
        secretHint: "车架号后四位 7712",
      };
      const [cp1, cp2] = await Promise.all([
        fetch(`${baseUrl}/api/items`, {
          method: "POST",
          headers: { cookie, "x-demo-role": "finder", "content-type": "application/json", "idempotency-key": crossKey },
          body: JSON.stringify(crossPayload),
        }),
        fetch(`${peerUrl}/api/items`, {
          method: "POST",
          headers: { cookie, "x-demo-role": "finder", "content-type": "application/json", "idempotency-key": crossKey },
          body: JSON.stringify(crossPayload),
        }),
      ]);
      assert.equal(cp1.status, 201);
      assert.equal(cp2.status, 201);
      const body1 = await cp1.json();
      const body2 = await cp2.json();
      assert.equal(body1.item.id, body2.item.id, "跨进程并发幂等必须返回同一物品 ID");
      const crossReplays = [cp1.headers.get("x-idempotent-replay"), cp2.headers.get("x-idempotent-replay")];
      assert.equal(crossReplays.filter((v) => v === "true").length, 1, "跨进程并发幂等必须有且仅有 1 次重放");
      const afterCrossProc = (await (await fetch(`${baseUrl}/api/health`)).json()).itemsCount;
      assert.equal(afterCrossProc, beforeCrossProc + 1, "跨进程并发提交同一幂等键只能新增 1 条帖子");
    } finally {
      peerChild.kill();
      await new Promise((r) => setTimeout(r, 250));
    }

    // 12. Ordinary callback exception in updateDatabase MUST NOT degrade to memory or execute callback twice!
    const errTestSqlite = join(tempDir, "err-test.sqlite");
    const errTestScript = join(tempDir, "err-test.ts");
    writeFileSync(errTestScript, `
      import assert from "node:assert/strict";
      import { storageEngineInfo, storageMode, updateDatabase } from "${storeImportPath}";
      async function run() {
        let calls = 0;
        let caught: unknown;
        try {
          await updateDatabase(() => {
            calls += 1;
            throw new Error("ordinary_business_exception");
          });
        } catch (err) {
          caught = err;
        }
        assert.ok(caught instanceof Error && caught.message === "ordinary_business_exception", "应原样抛出业务异常");
        assert.equal(calls, 1, "回调异常后绝不可重试执行第二次");
        assert.equal(storageMode(), "file", "普通业务异常绝不可触发内存降级");
        assert.equal(storageEngineInfo().engine, "sqlite", "存储引擎必须保持 sqlite");
      }
      run().catch((err) => { console.error(err); process.exit(1); });
    `, "utf8");
    runNode([...tsxArgs, errTestScript], {
      CAMPUS_STORAGE_ENGINE: "sqlite",
      CAMPUS_SQLITE_FILE: errTestSqlite,
      CAMPUS_DATA_FILE: "",
    });

    // 13. Interrupted running background job MUST recover on close/reopen and dead-letter once attempts exhausted!
    const engineImportPath = join(process.cwd(), "src", "lib", "db", "sqlite-engine.ts").replace(/\\/g, "/");
    const jobRecSqlite = join(tempDir, "job-recovery.sqlite");
    const jobRecScript = join(tempDir, "job-recovery.ts");
    writeFileSync(jobRecScript, `
      import assert from "node:assert/strict";
      import { SqliteEngine } from "${engineImportPath}";
      const e1 = new SqliteEngine(${JSON.stringify(jobRecSqlite)});
      assert.equal(e1.enqueueJob({ id: "job-crash-1", kind: "embedding.backfill", payload: { itemId: "x" }, maxAttempts: 2, delayMs: -100 }), true);
      const claimed1 = e1.claimDueJobs(5);
      assert.equal(claimed1.length, 1);
      assert.equal(claimed1[0].attempts, 1);
      // Close without completing -> simulates crash while running!
      e1.close();

      const e2 = new SqliteEngine(${JSON.stringify(jobRecSqlite)});
      const claimed2 = e2.claimDueJobs(5);
      assert.equal(claimed2.length, 1, "重启/重开后中断的 running 任务必须立即恢复并可再次领取");
      assert.equal(claimed2[0].id, "job-crash-1");
      assert.equal(claimed2[0].attempts, 2);
      // Crash a second time (attempts === maxAttempts === 2) -> next reopen must mark failed (dead-letter)!
      e2.close();

      const e3 = new SqliteEngine(${JSON.stringify(jobRecSqlite)});
      const claimed3 = e3.claimDueJobs(5);
      assert.equal(claimed3.length, 0);
      const summary = e3.jobSummary();
      assert.equal(summary.failed, 1, "超过最大重试次数的中断任务必须转入死信 failed");
      assert.equal(summary.running, 0);
      e3.close();
    `, "utf8");
    runNode([...tsxArgs, jobRecScript]);

    // 14. Idempotency Lease-Expiry Split-Brain Fencing: expired owner MUST roll back its business write and NOT create duplicate items!
    const fenceSqlite = join(tempDir, "fencing.sqlite");
    const fenceScript = join(tempDir, "fencing-test.ts");
    const idempImportPath = join(process.cwd(), "src", "lib", "domain", "idempotency.ts").replace(/\\/g, "/");
    const jobsImportPath = join(process.cwd(), "src", "lib", "domain", "jobs.ts").replace(/\\/g, "/");
    writeFileSync(fenceScript, `
      import assert from "node:assert/strict";
      import { activeSqliteEngine, readDatabase, updateDatabase } from "${storeImportPath}";
      import { IdempotencyLeaseLostError } from "${idempImportPath}";
      import { enqueueEmbeddingBackfillLocked, runEmbeddingBackfillJob } from "${jobsImportPath}";
      import { SqliteEngine } from "${engineImportPath}";

      async function run() {
        await readDatabase();
        const engine = activeSqliteEngine()!;
        const scope = "items:create:fence";
        const keyHash = "key-hash-fence-1";
        const payloadHash = "payload-hash-fence-1";

        // 1) Worker 1 reserves idempotency lease
        const r1 = engine.reserveIdempotency(scope, keyHash, payloadHash, 30_000);
        assert.equal(r1.state, "acquired");
        const owner1 = r1.ownerToken;

        // 2) Simulate lease expiry by accelerating expires_at in SQLite
        const rawMod = (process as unknown as { getBuiltinModule: (m: string) => { DatabaseSync: new (p: string) => { prepare: (s: string) => { run: (...a: unknown[]) => void }; close: () => void } } }).getBuiltinModule("node:sqlite");
        const rawDb = new rawMod.DatabaseSync(${JSON.stringify(fenceSqlite)});
        rawDb.prepare("UPDATE idempotency_keys SET expires_at = ? WHERE scope = ? AND key_hash = ?").run(Date.now() - 1000, scope, keyHash);
        rawDb.close();

        // 3) Worker 2 legitimately takes over the expired key and atomically commits item-owner-2
        const r2 = engine.reserveIdempotency(scope, keyHash, payloadHash, 30_000);
        assert.equal(r2.state, "acquired");
        const owner2 = r2.ownerToken;
        assert.notEqual(owner2, owner1);
        const now = new Date().toISOString();
        await updateDatabase((db) => {
          db.items.push({
            item: {
              id: "item-owner-2", type: "found", title: "接管者写入的帖子", description: "测试租约接管",
              category: "其他", location: "图书馆", color: "", tags: [], status: "open", isDemo: false, canVerify: false,
              occurredAt: now, createdAt: now, updatedAt: now,
            },
          });
        }, {
          afterWriteLocked(txEngine) {
            const ok = txEngine.saveIdempotencyIfOwnedLocked({
              scope, keyHash, payloadHash, statusCode: 201,
              responseJson: JSON.stringify({ item: { id: "item-owner-2" } }),
              expiresAt: Date.now() + 60_000,
            }, owner2);
            assert.equal(ok, true);
          },
        });

        // 4) Stale Worker 1 attempts to commit item-owner-1 with expired owner1 -> MUST fail fencing check and ROLL BACK item-owner-1!
        let fenceCaught = false;
        try {
          await updateDatabase((db) => {
            db.items.push({
              item: {
                id: "item-owner-1", type: "found", title: "过期持有者试图写入的重复帖子", description: "必须被回滚",
                category: "其他", location: "图书馆", color: "", tags: [], status: "open", isDemo: false, canVerify: false,
                occurredAt: now, createdAt: now, updatedAt: now,
              },
            });
          }, {
            afterWriteLocked(txEngine) {
              const ok = txEngine.saveIdempotencyIfOwnedLocked({
                scope, keyHash, payloadHash, statusCode: 201,
                responseJson: JSON.stringify({ item: { id: "item-owner-1" } }),
                expiresAt: Date.now() + 60_000,
              }, owner1);
              if (!ok) throw new IdempotencyLeaseLostError();
            },
          });
        } catch (err) {
          fenceCaught = err instanceof IdempotencyLeaseLostError;
        }
        assert.equal(fenceCaught, true, "过期占位者在提交事务时必须触发 IdempotencyLeaseLostError");

        const snap = await readDatabase();
        const ids = new Set(snap.items.map(({ item }) => item.id));
        assert.equal(ids.has("item-owner-2"), true, "接管者的帖子必须保留");
        assert.equal(ids.has("item-owner-1"), false, "过期占位者的重复帖子必须被 SQLite 事务回滚");

        // 15. Background Job Lease-Expiry Ownership Fencing: stale worker MUST NOT overwrite new worker's running state!
        const jobDbPath = ${JSON.stringify(join(tempDir, "job-fencing.sqlite"))};
        const je1 = new SqliteEngine(jobDbPath);
        const je2 = new SqliteEngine(jobDbPath);
        assert.equal(je1.enqueueJob({ id: "job-fence-1", kind: "embedding.backfill", payload: { itemId: "y" }, maxAttempts: 3, delayMs: -100 }), true);

        const c1 = je1.claimDueJobs(5, 30);
        assert.equal(c1.length, 1);
        const token1 = c1[0].claimToken;
        assert.ok(token1);

        // Wait for lease to expire, then je2 reclaims with a fresh fencing claimToken2
        await new Promise((r) => setTimeout(r, 60));
        const c2 = je2.claimDueJobs(5, 30_000);
        assert.equal(c2.length, 1);
        const token2 = c2[0].claimToken;
        assert.ok(token2 && token2 !== token1);
        assert.equal(c2[0].attempts, 2);

        // Stale je1 tries to mark completed or failed using old token1 -> MUST be rejected (false / "stale")!
        assert.equal(je1.completeJob("job-fence-1", token1), false, "过期旧执行者绝不可将已接管任务标为 completed");
        assert.equal(je1.failJob("job-fence-1", "stale error", 0, token1), "stale", "过期旧执行者绝不可将已接管任务改写为失败/重入队");
        assert.equal(je2.jobSummary().running, 1, "新执行者的 running 状态必须保持完好");

        // Current owner je2 completes with valid token2 -> succeeds!
        assert.equal(je2.completeJob("job-fence-1", token2), true, "当前有效持有者应成功完成任务");
        assert.equal(je2.jobSummary().completed, 1);

        je1.close();
        je2.close();

        // 16. Vector Backfill Fencing: lease expiry + status-only change + content-change requeue + already-embedded guard + Transactional Outbox!
        const vecDbPath = ${JSON.stringify(join(tempDir, "vec-fencing.sqlite"))};
        const ve1 = new SqliteEngine(vecDbPath);
        const ve2 = new SqliteEngine(vecDbPath);
        const t0 = new Date().toISOString();
        ve1.writeSnapshot({
          version: 1,
          items: [
            {
              item: {
                id: "vec-item-1", type: "found", title: "向量栅栏测试物品", description: "测试旧执行者不得覆盖新向量",
                category: "生活用品", location: "图书馆", color: "黑色", tags: [], status: "open", isDemo: false, canVerify: false,
                occurredAt: t0, createdAt: t0, updatedAt: t0,
              },
            },
            {
              item: {
                id: "vec-item-status", type: "lost", title: "状态变更仍须补算测试", description: "补算期间状态变为已找回不应放弃补算",
                category: "生活用品", location: "图书馆", color: "绿色", tags: [], status: "open", isDemo: false, canVerify: false,
                occurredAt: t0, createdAt: t0, updatedAt: t0,
              },
            },
            {
              item: {
                id: "vec-item-content", type: "found", title: "内容变更版本测试物品", description: "测试内容变更后旧向量不得写入并重入队",
                category: "生活用品", location: "图书馆", color: "白色", tags: [], status: "open", isDemo: false, canVerify: false,
                occurredAt: t0, createdAt: t0, updatedAt: t0,
              },
            },
            {
              item: {
                id: "vec-item-existing", type: "found", title: "已有向量保护测试物品", description: "测试外部先写入有效向量后旧任务不得覆盖",
                category: "生活用品", location: "图书馆", color: "蓝色", tags: [], status: "open", isDemo: false, canVerify: false,
                occurredAt: t0, createdAt: t0, updatedAt: t0,
              },
            },
          ],
          claims: [],
        });

        const oldVec = Array.from({ length: 768 }, (_, i) => (i === 0 ? 1 : 0));
        const newVec = Array.from({ length: 768 }, (_, i) => (i === 1 ? 1 : 0));
        const freshVec = Array.from({ length: 768 }, (_, i) => (i === 2 ? 1 : 0));

        // 16a. Stale expired worker MUST NOT overwrite Worker 2's newer vector
        assert.equal(ve1.enqueueJob({ id: "vjob-1", kind: "embedding.backfill", payload: { itemId: "vec-item-1" }, maxAttempts: 3, delayMs: -100 }), true);
        const vc1 = ve1.claimDueJobs(1, 30);
        const slowWorker1 = runEmbeddingBackfillJob(vc1[0], {
          engine: ve1,
          embedFn: async () => {
            await new Promise((r) => setTimeout(r, 90));
            return oldVec;
          },
        });
        await new Promise((r) => setTimeout(r, 50));
        const vc2 = ve2.claimDueJobs(1, 30_000);
        const res2 = await runEmbeddingBackfillJob(vc2[0], { engine: ve2, embedFn: async () => newVec });
        assert.equal(res2, "completed");
        const res1 = await slowWorker1;
        assert.equal(res1, "stale_lease", "租约过期后旧执行者写向量必须返回 stale_lease");
        assert.deepEqual(ve2.readSnapshot().items.find(({ item }) => item.id === "vec-item-1")?.embedding, newVec);

        // 16b. Status-only change (open -> resolved, updated_at bumped) MUST still complete and write vector!
        assert.equal(ve1.enqueueJob({ id: "vjob-status", kind: "embedding.backfill", payload: { itemId: "vec-item-status" }, maxAttempts: 3, delayMs: -100 }), true);
        const vcStatus = ve1.claimDueJobs(1, 30_000);
        const resStatus = await runEmbeddingBackfillJob(vcStatus[0], {
          engine: ve1,
          embedFn: async () => {
            const snapNow = ve2.readSnapshot();
            const target = snapNow.items.find(({ item }) => item.id === "vec-item-status")!;
            target.item.status = "resolved";
            target.item.updatedAt = new Date(Date.now() + 5000).toISOString();
            ve2.writeSnapshot(snapNow);
            return newVec;
          },
        });
        assert.equal(resStatus, "completed", "物品仅状态变更（如已找回）时补算任务必须正常完成并写入向量");
        assert.deepEqual(ve2.readSnapshot().items.find(({ item }) => item.id === "vec-item-status")?.embedding, newVec);

        // 16c. Actual content edit (title changed) MUST NOT write stale vector AND MUST requeue for fresh vector!
        assert.equal(ve1.enqueueJob({ id: "vjob-content", kind: "embedding.backfill", payload: { itemId: "vec-item-content" }, maxAttempts: 3, delayMs: -100 }), true);
        const vcContent = ve1.claimDueJobs(1, 30_000);
        const resContent = await runEmbeddingBackfillJob(vcContent[0], {
          engine: ve1,
          embedFn: async () => {
            const snapNow = ve2.readSnapshot();
            const target = snapNow.items.find(({ item }) => item.id === "vec-item-content")!;
            target.item.title = "修改后的全新物品标题";
            target.item.updatedAt = new Date(Date.now() + 5000).toISOString();
            ve2.writeSnapshot(snapNow);
            return oldVec;
          },
        });
        assert.equal(resContent, "requeued_stale_content", "物品内容变更后不得写入旧向量，且必须重入队");
        assert.equal(ve2.readSnapshot().items.find(({ item }) => item.id === "vec-item-content")?.embedding, undefined);
        // Re-claim the requeued job -> now succeeds with freshVec!
        const vcContentRetry = ve2.claimDueJobs(1, 30_000);
        assert.equal(vcContentRetry.length, 1);
        const resContentRetry = await runEmbeddingBackfillJob(vcContentRetry[0], { engine: ve2, embedFn: async () => freshVec });
        assert.equal(resContentRetry, "completed");
        assert.deepEqual(ve2.readSnapshot().items.find(({ item }) => item.id === "vec-item-content")?.embedding, freshVec);

        // 16d. Another operation writes a valid vector while updated_at stays unchanged -> old backfill MUST NOT overwrite it!
        assert.equal(ve1.enqueueJob({ id: "vjob-existing", kind: "embedding.backfill", payload: { itemId: "vec-item-existing" }, maxAttempts: 3, delayMs: -100 }), true);
        const vcExisting = ve1.claimDueJobs(1, 30_000);
        const resExisting = await runEmbeddingBackfillJob(vcExisting[0], {
          engine: ve1,
          embedFn: async () => {
            const snapNow = ve2.readSnapshot();
            const target = snapNow.items.find(({ item }) => item.id === "vec-item-existing")!;
            // Keep updatedAt identical while another operation writes newVec!
            target.embedding = newVec;
            ve2.writeSnapshot(snapNow);
            return oldVec;
          },
        });
        assert.equal(resExisting, "already_embedded", "外部已写入有效向量时旧任务必须返回 already_embedded 且不得覆盖");
        assert.deepEqual(ve2.readSnapshot().items.find(({ item }) => item.id === "vec-item-existing")?.embedding, newVec);

        // 16d-2. Non-null INVALID/short vector in DB MUST be repaired by backfill instead of left broken!
        const repairRaw = new rawMod.DatabaseSync(vecDbPath);
        repairRaw.prepare(
          "INSERT INTO items (id, type, title, category, location, color, tags_json, description, status, is_demo, can_verify, occurred_at, created_at, updated_at, embedding_json) VALUES ('vec-item-corrupt', 'found', '损坏向量修复测试', '其他', '图书馆', '黑色', '[]', '维度不足的无效向量应被补算修复', 'open', 0, 0, ?, ?, ?, '[0.1,0.2,0.3]')",
        ).run(t0, t0, t0);
        repairRaw.close();
        assert.equal(ve1.enqueueJob({ id: "vjob-corrupt", kind: "embedding.backfill", payload: { itemId: "vec-item-corrupt" }, maxAttempts: 3, delayMs: -100 }), true);
        const vcCorrupt = ve1.claimDueJobs(1, 30_000);
        const resCorrupt = await runEmbeddingBackfillJob(vcCorrupt[0], { engine: ve1, embedFn: async () => freshVec });
        assert.equal(resCorrupt, "completed", "非空但维度无效的向量必须被补算修复并返回 completed");
        assert.deepEqual(ve2.readSnapshot().items.find(({ item }) => item.id === "vec-item-corrupt")?.embedding, freshVec);

        // 16e. Transactional outbox rollback check: aborting tx rolls back BOTH item and outbox job!
        let aborted = false;
        try {
          ve1.inTransaction(() => {
            const snap = ve1.readSnapshot();
            snap.items.push({
              item: {
                id: "tx-rollback-item", type: "found", title: "回滚测试", description: "测试事务型Outbox原子回滚",
                category: "其他", location: "图书馆", color: "", tags: [], status: "open", isDemo: false, canVerify: false,
                occurredAt: t0, createdAt: t0, updatedAt: t0,
              },
            });
            ve1.writeSnapshotLocked(snap);
            enqueueEmbeddingBackfillLocked(ve1, "tx-rollback-item", "fp-rollback");
            throw new Error("simulated_crash_before_commit");
          });
        } catch {
          aborted = true;
        }
        assert.equal(aborted, true);
        assert.equal(ve1.readSnapshot().items.some(({ item }) => item.id === "tx-rollback-item"), false);
        assert.equal(ve1.jobSummary().pending, 0, "事务回滚后 Outbox 补偿任务必须同步回滚，零孤立任务");

        ve1.close();
        ve2.close();

        // 17. P1-06 Corrupt-Row Safe Migration Test: invalid status in v6 parking_violations MUST fail & roll back (zero silent drop!)
        const badMigPath = ${JSON.stringify(join(tempDir, "bad-v6-migration.sqlite"))};
        const badRaw = new rawMod.DatabaseSync(badMigPath);
        const { SQLITE_MIGRATIONS } = await import(${JSON.stringify(pathToFileURL(join(process.cwd(), "src", "lib", "db", "migrations.ts")).href)});
        badRaw.exec("CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL);");
        for (const m of SQLITE_MIGRATIONS.filter((entry) => entry.version <= 6)) {
          badRaw.exec(m.sql);
          badRaw.prepare("INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)").run(m.version, m.name, t0);
        }
        // Disable check temporarily via a malformed legacy table without CHECK (simulating corrupt row)
        badRaw.exec("DROP TABLE parking_violations;");
        badRaw.exec("CREATE TABLE parking_violations (id TEXT PRIMARY KEY, reporter_id TEXT NOT NULL, campus_place_id TEXT, location_label TEXT NOT NULL, violation_type TEXT NOT NULL, description TEXT, image_url TEXT, status TEXT NOT NULL, created_at TEXT NOT NULL, resolved_at TEXT);");
        badRaw.prepare("INSERT INTO parking_violations (id, reporter_id, location_label, violation_type, status, created_at) VALUES ('corrupt-v1', 'demo:loser', '图书馆', '堵通道', 'INVALID_STATUS', ?)").run(t0);
        badRaw.close();

        let badMigThrew = false;
        try {
          const brokenEngine = new SqliteEngine(badMigPath);
          brokenEngine.close();
        } catch {
          badMigThrew = true;
        }
        assert.equal(badMigThrew, true, "P1-06: 异常状态记录在 v7 迁移时必须报错回滚，绝不可静默丢弃");
        const verifyRolledBack = new rawMod.DatabaseSync(badMigPath);
        const keptCount = verifyRolledBack.prepare("SELECT COUNT(*) AS c FROM parking_violations WHERE id = 'corrupt-v1'").get();
        verifyRolledBack.close();
        assert.equal(Number(keptCount.c), 1, "P1-06: 迁移回滚后原表记录必须完整保留");

        // 18. P1-03 Legacy 64-Hex Session Actor Migration (v7 -> v8) MUST hash raw session IDs and preserve ownership!
        const legacyPath = ${JSON.stringify(join(tempDir, "legacy-v7-actors.sqlite"))};
        const legacyRaw = new rawMod.DatabaseSync(legacyPath);
        const legacyCookie = "a".repeat(64);
        legacyRaw.exec("CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL);");
        for (const m of SQLITE_MIGRATIONS.filter((entry) => entry.version <= 7)) {
          legacyRaw.exec(m.sql);
          legacyRaw.prepare("INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)").run(m.version, m.name, t0);
        }
        legacyRaw.prepare("INSERT INTO bikes (id, owner_id, brand, vehicle_type, color, frame_number, messages_json, created_at) VALUES ('legacy-bike-1', ?, '老版本捷安特', '山地车', '白色', 'OLD20250001', '[]', ?)").run(legacyCookie + ":loser", t0);
        legacyRaw.prepare("INSERT INTO agent_tasks (id, session_id, intent, details_json, clues_json, initial_json, updates_json, seq) VALUES ('legacy-task-1', ?, 'lost', '{}', '{}', '[]', '[]', 0)").run(legacyCookie);
        legacyRaw.close();

        const upgradedEngine = new SqliteEngine(legacyPath);
        const { sessionActorKey } = await import(${JSON.stringify(pathToFileURL(join(process.cwd(), "src", "lib", "domain", "actor-key.ts")).href)});
        const expectedKey = sessionActorKey(legacyCookie);
        const upgradedSnap = upgradedEngine.readSnapshot();
        assert.equal(upgradedSnap.bikes?.find((b) => b.id === "legacy-bike-1")?.ownerId, expectedKey + ":loser", "P1-03: 旧车主车辆 ownerId 必须自动迁移为哈希身份并保留归属");
        assert.equal(upgradedSnap.agentTasks?.find((t) => t.id === "legacy-task-1")?.session, expectedKey, "P1-03: 旧小智任务 session_id 必须自动迁移为哈希身份");
        upgradedEngine.close();
      }
      run().catch((err) => { console.error(err); process.exit(1); });
    `, "utf8");
    runNode([...tsxArgs, fenceScript], {
      CAMPUS_STORAGE_ENGINE: "sqlite",
      CAMPUS_SQLITE_FILE: fenceSqlite,
      CAMPUS_DATA_FILE: "",
    });

    console.log("企业级架构验收自测全部通过（含向量写栅栏与版本校验 / 事务型Outbox原子提交 / 幂等与任务租约Fencing / 跨进程并发幂等 / 回调异常隔离 / 中断任务恢复 / 回滚开关 / 深字段迁移 / WAL热备 / 多进程事务）。");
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
