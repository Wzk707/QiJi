import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PORT = 3096;
const PROD_PORT = 3095;
const BASE = `http://127.0.0.1:${PORT}`;
const PROD_BASE = `http://127.0.0.1:${PROD_PORT}`;
const tempDir = mkdtempSync(join(tmpdir(), "qiji-smoke-"));
const sqliteFile = join(tempDir, "campus.sqlite");
const prodSqliteFile = join(tempDir, "campus-prod.sqlite");

function assert(cond, msg) {
  if (!cond) throw new Error(`SMOKE TEST FAILED: ${msg}`);
}

async function waitForReady(origin) {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${origin}/api/health`);
      if (r.ok) return;
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Server at ${origin} did not become ready`);
}

async function createSession(origin) {
  const res = await fetch(`${origin}/api/session`, { method: "POST" });
  assert(res.ok, `session init failed: ${res.status}`);
  const cookie = res.headers.get("set-cookie")?.split(";")[0];
  assert(cookie, "missing session cookie");
  return cookie;
}

function startServer(port, extraEnv) {
  return spawn(
    process.execPath,
    [join(process.cwd(), "node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", String(port)],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        CAMPUS_STORAGE_ENGINE: "sqlite",
        ZHIPU_API_KEY: "",
        DASHSCOPE_API_KEY: "",
        AMAP_SECURITY_CODE: "",
        ...extraEnv,
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
}

const server = startServer(PORT, { CAMPUS_SQLITE_FILE: sqliteFile, CAMPUS_DEMO_MODE: "true" });
const prodServer = startServer(PROD_PORT, {
  CAMPUS_SQLITE_FILE: prodSqliteFile,
  CAMPUS_DEMO_MODE: "false",
  CAMPUS_ADMIN_TOKEN: "test-prod-admin-secret-01",
});

try {
  await Promise.all([waitForReady(BASE), waitForReady(PROD_BASE)]);
  const studentA = await createSession(BASE);
  const studentB = await createSession(BASE);
  const admin = await createSession(BASE);
  const rawCookieHex = studentA.split("=")[1];

  // H2 + P1-01 + P2-06: Production mode enforces server-side admin token on APIs AND /stats SSR; health resetEnabled matches
  const prodHealth = await fetch(`${PROD_BASE}/api/health`).then((r) => r.json());
  assert(prodHealth.resetEnabled === true, "P2-06: resetEnabled must reflect CAMPUS_ADMIN_TOKEN");
  const prodStudent = await createSession(PROD_BASE);
  const prodDeny = await fetch(`${PROD_BASE}/api/admin/diagnostics`, {
    headers: { cookie: prodStudent, "x-demo-role": "admin" },
  });
  assert(prodDeny.status === 403, `H2: expected 403 without admin token, got ${prodDeny.status}`);
  const prodAllow = await fetch(`${PROD_BASE}/api/admin/diagnostics`, {
    headers: { cookie: prodStudent, "x-demo-role": "admin", "x-admin-token": "test-prod-admin-secret-01" },
  });
  assert(prodAllow.status === 200, `H2: expected 200 with valid admin token, got ${prodAllow.status}`);
  const prodStatsDeniedHtml = await fetch(`${PROD_BASE}/stats`, { headers: { cookie: prodStudent } }).then((r) => r.text());
  assert(
    !prodStatsDeniedHtml.includes("违停高发点位") && !prodStatsDeniedHtml.includes("切换管理员视角"),
    "P1-01: production /stats must not render metrics or demo admin toggle without server auth",
  );
  const prodStatsAllowedHtml = await fetch(`${PROD_BASE}/stats`, {
    headers: { cookie: prodStudent, "x-admin-token": "test-prod-admin-secret-01" },
  }).then((r) => r.text());
  assert(prodStatsAllowedHtml.includes("违停高发点位"), "P1-01: production /stats with valid admin token should render dashboard");
  const prodHomeHtml = await fetch(`${PROD_BASE}/`, { headers: { cookie: prodStudent } }).then((r) => r.text());
  assert(!prodHomeHtml.includes("管理员视角"), "P1-01: production homepage must hide demo admin switcher");
  console.log("[PASS H2 & P1-01 & P2-06] Production mode isolates APIs, /stats SSR, role switcher, and health resetEnabled");

  // P2-02: Normalized frameNumber rejects pure punctuation like "----"
  const badFrameRes = await fetch(`${BASE}/api/bikes`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: studentA },
    body: JSON.stringify({ brand: "捷安特", vehicleType: "山地车", color: "黑", frameNumber: "----" }),
  });
  assert(badFrameRes.status === 400, `P2-02: frameNumber '----' expected 400, got ${badFrameRes.status}`);
  console.log("[PASS P2-02] Pure-separator frameNumber rejected (400)");

  // M5 + M6: Concurrent duplicate bike registration blocked; public QR page hides frameNumber & parkingZoneLabel
  const bikePayload = JSON.stringify({
    brand: "捷安特 XTC 800", vehicleType: "山地车", color: "金属灰",
    frameNumber: "GIANTXTC20269901", parkingZoneId: "hongwen",
  });
  const [b1, b2] = await Promise.all([
    fetch(`${BASE}/api/bikes`, { method: "POST", headers: { "content-type": "application/json", cookie: studentA }, body: bikePayload }),
    fetch(`${BASE}/api/bikes`, { method: "POST", headers: { "content-type": "application/json", cookie: studentA }, body: bikePayload }),
  ]);
  const statuses = [b1.status, b2.status].sort();
  assert(statuses[0] === 201 && statuses[1] === 409, `M5: expected [201, 409] on concurrent duplicate bike, got ${statuses.join(",")}`);
  const createdBike = (b1.status === 201 ? await b1.json() : await b2.json()).bike;

  const pubBikeRes = await fetch(`${BASE}/api/bikes/${createdBike.id}`);
  assert(pubBikeRes.ok, "M6: public bike fetch failed");
  const pubBikeText = await pubBikeRes.text();
  assert(!pubBikeText.includes("GIANTXTC20269901") && !pubBikeText.includes("parkingZoneLabel"), "M6: public bike leaked frameNumber or parkingZoneLabel");
  console.log("[PASS M5 & M6] Concurrent duplicate frame rejected (409); QR public view hides frameNumber & parkingZoneLabel");

  // H3 + H4 + H5: Violation strict notify/resolve + 1-to-1 move closure + owner-only confirmation
  const v1 = (await fetch(`${BASE}/api/violations`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: studentA },
    body: JSON.stringify({ campusPlaceId: "hongwen", violationType: "堵通道", description: "违停工单1" }),
  }).then((r) => r.json())).violation;
  const v2 = (await fetch(`${BASE}/api/violations`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: studentA },
    body: JSON.stringify({ campusPlaceId: "hongwen", violationType: "未入线", description: "违停工单2" }),
  }).then((r) => r.json())).violation;

  // H1: public /api/violations & /api/zombies & home HTML must never expose reporterId or raw session cookie
  const vListText = await fetch(`${BASE}/api/violations`).then((r) => r.text());
  const zListText = await fetch(`${BASE}/api/zombies`).then((r) => r.text());
  const homeHtml = await fetch(`${BASE}/`, { headers: { cookie: studentB } }).then((r) => r.text());
  assert(!vListText.includes("reporterId") && !vListText.includes(rawCookieHex), "H1: /api/violations leaked reporterId or session");
  assert(!zListText.includes("reporterId") && !zListText.includes(rawCookieHex), "H1: /api/zombies leaked reporterId or session");
  assert(!homeHtml.includes("reporterId") && !homeHtml.includes(rawCookieHex), "H1: home SSR leaked reporterId or session");
  console.log("[PASS H1] Public APIs & homepage SSR zero reporterId/session exposure");

  // H3: notify without linkedBikeId -> 400
  const badNotify = await fetch(`${BASE}/api/violations/${v1.id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json", cookie: admin, "x-demo-role": "admin" },
    body: JSON.stringify({ action: "notify" }),
  });
  assert(badNotify.status === 400, `H3: notify without linkedBikeId expected 400, got ${badNotify.status}`);

  // H4: bad JSON or unknown action -> 400 (never resolves)
  const badBody = await fetch(`${BASE}/api/violations/${v1.id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json", cookie: admin, "x-demo-role": "admin" },
    body: "{invalid-json",
  });
  assert(badBody.status === 400, `H4: malformed JSON expected 400, got ${badBody.status}`);

  // Notify v1 twice -> remains notified (never resolves, never duplicates move_request)
  const n1 = await fetch(`${BASE}/api/violations/${v1.id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json", cookie: admin, "x-demo-role": "admin" },
    body: JSON.stringify({ action: "notify", linkedBikeId: createdBike.id }),
  }).then((r) => r.json());
  const n1Again = await fetch(`${BASE}/api/violations/${v1.id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json", cookie: admin, "x-demo-role": "admin" },
    body: JSON.stringify({ action: "notify", linkedBikeId: createdBike.id }),
  }).then((r) => r.json());
  assert(n1.violation.status === "notified" && n1Again.violation.status === "notified", "H4: repeat notify must stay notified");
  // P2-01: repeat notify with a DIFFERENT bike returns 409 (never silently keeps old bike as 200)
  const notifyOtherBike = await fetch(`${BASE}/api/violations/${v1.id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json", cookie: admin, "x-demo-role": "admin" },
    body: JSON.stringify({ action: "notify", linkedBikeId: "demo-bike-giant-01" }),
  });
  assert(notifyOtherBike.status === 409, `P2-01: repeat notify with different bike expected 409, got ${notifyOtherBike.status}`);
  console.log("[PASS H3 & H4 & P2-01] Strict notify requires verified bike, repeat same-bike idempotent, other-bike 409");

  // Notify v2 on SAME bike, then confirm ONLY v1's move_request -> v1 resolves, v2 stays notified
  await fetch(`${BASE}/api/violations/${v2.id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json", cookie: admin, "x-demo-role": "admin" },
    body: JSON.stringify({ action: "notify", linkedBikeId: createdBike.id }),
  });
  const ownerBikes = await fetch(`${BASE}/api/bikes`, { headers: { cookie: studentA } }).then((r) => r.json());
  const myBike = ownerBikes.bikes.find((b) => b.id === createdBike.id);
  const msgForV1 = myBike.messages.find((m) => m.violationId === v1.id);
  assert(msgForV1 && myBike.messages.filter((m) => m.violationId === v1.id).length === 1, "H5: expected exactly 1 move_request for v1");

  // Admin cannot confirm moved on behalf of owner
  const adminConfirm = await fetch(`${BASE}/api/bikes/${createdBike.id}/messages`, {
    method: "PATCH",
    headers: { "content-type": "application/json", cookie: admin, "x-demo-role": "admin" },
    body: JSON.stringify({ messageId: msgForV1.id }),
  });
  assert(adminConfirm.status === 403, `H5: admin confirming owner move expected 403, got ${adminConfirm.status}`);

  // Owner confirms v1 reminder -> v1 resolved, v2 STILL notified!
  const ownerConfirm = await fetch(`${BASE}/api/bikes/${createdBike.id}/messages`, {
    method: "PATCH",
    headers: { "content-type": "application/json", cookie: studentA },
    body: JSON.stringify({ messageId: msgForV1.id }),
  });
  assert(ownerConfirm.ok, "H5: owner confirm failed");
  const afterVios = (await fetch(`${BASE}/api/violations`).then((r) => r.json())).violations;
  assert(afterVios.find((v) => v.id === v1.id).status === "resolved", "H5: v1 should be resolved");
  assert(afterVios.find((v) => v.id === v2.id).status === "notified", "H5: v2 must remain notified");
  console.log("[PASS H5] 1-to-1 move_request closure & owner-only confirmation verified");

  // P1-05: Deleting bike while v2 is still active (notified) must be rejected with 409
  const delBlocked = await fetch(`${BASE}/api/bikes/${createdBike.id}`, {
    method: "DELETE",
    headers: { cookie: studentA },
  });
  assert(delBlocked.status === 409, `P1-05: deleting bike with active violation expected 409, got ${delBlocked.status}`);

  // P1-04: Admin manual resolve on v2 must atomically mark v2's move_request as admin_closed (no longer pending)
  const resolveV2 = await fetch(`${BASE}/api/violations/${v2.id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json", cookie: admin, "x-demo-role": "admin" },
    body: JSON.stringify({ action: "resolve", resolutionNote: "保卫处现场移至规范车位" }),
  });
  assert(resolveV2.ok, `P1-04: admin resolve v2 failed ${resolveV2.status}`);
  const ownerBikesAfterResolve = await fetch(`${BASE}/api/bikes`, { headers: { cookie: studentA } }).then((r) => r.json());
  const msgForV2 = ownerBikesAfterResolve.bikes.find((b) => b.id === createdBike.id).messages.find((m) => m.violationId === v2.id);
  assert(msgForV2?.status === "admin_closed", `P1-04: expected move_request status admin_closed, got ${msgForV2?.status}`);

  // Now that all linked violations are resolved, owner can delete the bike (200)
  const delAllowed = await fetch(`${BASE}/api/bikes/${createdBike.id}`, {
    method: "DELETE",
    headers: { cookie: studentA },
  });
  assert(delAllowed.status === 200, `P1-05: deleting bike after violations resolved expected 200, got ${delAllowed.status}`);
  console.log("[PASS P1-04 & P1-05] Admin resolve closes linked reminder (admin_closed); active violation blocks bike deletion (409)");

  // P1-02: Xiaozhi agent_tasks must NOT store raw session cookie hex in SQLite
  const agentTaskId = randomBytes(16).toString("hex");
  const agentRes = await fetch(`${BASE}/api/agent`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: studentA },
    body: JSON.stringify({
      id: agentTaskId,
      message: "昨天下午3点在李文正图书馆东侧停放区丢了一辆白色捷安特山地车，后轮上着黑色U型锁，车座下面有贴纸",
      draft: {
        intent: "lost",
        details: { item: "白色捷安特山地车", place: "李文正图书馆", time: "昨天下午3点", features: "黑色U型锁" },
        asked: ["features", "place", "time"],
      },
    }),
  });
  assert(agentRes.ok, `P1-02: agent POST failed ${agentRes.status}`);
  const agentJson = await agentRes.json();
  assert(agentJson.task?.id === agentTaskId, `P1-02: expected agent task to be created, got ${JSON.stringify(agentJson)}`);
  const agentGetOwn = await fetch(`${BASE}/api/agent?task=${agentTaskId}`, { headers: { cookie: studentA } });
  assert(agentGetOwn.status === 200, `P1-02: owner GET /api/agent expected 200, got ${agentGetOwn.status}`);
  const agentGetOther = await fetch(`${BASE}/api/agent?task=${agentTaskId}`, { headers: { cookie: studentB } });
  assert(agentGetOther.status === 404, `P1-02: other student GET /api/agent expected 404, got ${agentGetOther.status}`);
  const sqliteMod = process.getBuiltinModule("node:sqlite");
  const checkDb = new sqliteMod.DatabaseSync(sqliteFile);
  try {
    const rawAgentRows = checkDb.prepare("SELECT COUNT(*) AS c FROM agent_tasks WHERE session_id = ?").get(rawCookieHex);
    assert(Number(rawAgentRows.c) === 0, "P1-02: agent_tasks.session_id stored raw session cookie!");
    const totalAgentRows = checkDb.prepare("SELECT COUNT(*) AS c FROM agent_tasks WHERE id = ?").get(agentTaskId);
    assert(Number(totalAgentRows.c) === 1, "P1-02: agent task was not persisted");
  } finally {
    checkDb.close();
  }
  console.log("[PASS P1-02] Xiaozhi agent_tasks stores hashed actor key (zero raw session cookie)");

  // M2: Student B homepage shows only Student B's own pending move count (1 demo), NOT Student A's violation reminder
  assert(homeHtml.includes("你的名下有 1 条待响应挪车提醒"), "M2: homepage move count should match personal archive (1)");
  console.log("[PASS M2] Homepage personal pending move count matches student archive");

  // M1: Zombie bike strict forward-only adjacent transitions
  const zCreated = (await fetch(`${BASE}/api/zombies`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: studentA },
    body: JSON.stringify({ title: "测试僵尸车", campusPlaceId: "linlu-8" }),
  }).then((r) => r.json())).zombie;
  const studentScope=async cookie=>(await (await fetch(BASE+"/api/zombies?scope=student",{headers:{cookie}})).json()).zombies;
  assert((await studentScope(studentA)).some(z=>z.id===zCreated.id) &&
    !(await studentScope(studentB)).some(z=>z.id===zCreated.id),"student pending reports");
  const zSkip = await fetch(`${BASE}/api/zombies/${zCreated.id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json", cookie: admin, "x-demo-role": "admin" },
    body: JSON.stringify({ stage: "cleared" }),
  });
  assert(zSkip.status === 409, `M1: skip reported->cleared expected 409, got ${zSkip.status}`);
  for (const stage of ["public_notice", "impounded", "cleared"]) {
    if(stage==="impounded"){
      const early=await fetch(BASE+"/api/zombies/"+zCreated.id,{method:"PATCH",headers:{"content-type":"application/json",cookie:admin,"x-demo-role":"admin"},body:JSON.stringify({stage})});
      assert(early.status===409,"notice window requires reason");
    }
    const res = await fetch(`${BASE}/api/zombies/${zCreated.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json", cookie: admin, "x-demo-role": "admin" },
      body: JSON.stringify({ stage,reason:stage==="impounded"?"演练提前处置原因":undefined }),
    });
    assert(res.ok, `M1: valid transition to ${stage} failed`);
  }
  const internal=await fetch(BASE+"/api/zombies?scope=admin",{headers:{cookie:admin,"x-demo-role":"admin"}}).then(r=>r.json());
  assert(internal.zombies.find(z=>z.id===zCreated.id)?.early?.reason==="演练提前处置原因","reason persisted");
  assert(!(await fetch(BASE+"/api/zombies").then(r=>r.text())).includes("演练提前处置原因"),"internal reason excluded");
  const zRollback = await fetch(`${BASE}/api/zombies/${zCreated.id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json", cookie: admin, "x-demo-role": "admin" },
    body: JSON.stringify({ stage: "reported" }),
  });
  assert(zRollback.status === 409, `M1: rollback cleared->reported expected 409, got ${zRollback.status}`);
  console.log("[PASS M1] Zombie stage skip & rollback blocked (409); forward progression passed");

  // M3: Parking zones zero legacy shared bike bias
  const zonesRes = await fetch(`${BASE}/api/parking-zones`).then((r) => r.json());
  assert(zonesRes.zones.every((z) => z.availableSharedCount === 0), "M3: parking zones still affected by legacy shared bikes");
  console.log("[PASS M3] Parking zones use unified real governance stats");

  const scene = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
  const batch = {placeId:"hongwen",detail:"南门",destination:"中区暂存点",count:23,reason:"占用通道",
    movedAt:new Date(Date.now()-60000).toISOString(),before:[scene],after:[scene]};
  const postBatch = (cookie,body) => fetch(BASE+"/api/relocations",{method:"POST",headers:{
    cookie,"x-demo-role":cookie===admin?"admin":"loser","content-type":"application/json"},body:JSON.stringify(body)});
  assert((await postBatch(studentA,batch)).status===403,"admin only");
  assert((await postBatch(admin,{...batch,count:0})).status===400,"positive count");
  assert((await postBatch(admin,{...batch,after:[]})).status===400,"require destination photo");
  const saved = await (await postBatch(admin,batch)).json();
  assert(saved.id && saved.count===23,"published");
  assert((await (await postBatch(admin,batch)).json()).id===saved.id,"duplicate batch");
  const publicFeed = await fetch(BASE+"/api/relocations").then(r=>r.json());
  assert(publicFeed.notices.length===1 && !JSON.stringify(publicFeed).includes("vectors") && !publicFeed.notices[0].before,"public feed summary");
  const hit = await fetch(BASE+"/api/relocations/search",{method:"POST",headers:{cookie:studentA,"content-type":"application/json"},body:JSON.stringify({image:scene})}).then(r=>r.json());
  assert(!hit.online && hit.results[0]?.id===saved.id,"offline exact photo lookup");
  assert((await fetch(BASE+"/moves/"+saved.id).then(r=>r.text())).includes(batch.destination),"notice details");
  assert((await fetch(BASE+"/api/claims",{method:"POST",headers:{cookie:studentB}})).status===410,"claims retired");
  console.log("[PASS] Migration bulletin workflow");

  // P1-07: Empty zombie_bikes table must stay empty (0 records), never auto-reseed 3 records
  const clearZDb = new sqliteMod.DatabaseSync(sqliteFile);
  try {
    clearZDb.exec("DELETE FROM zombie_bikes;");
  } finally {
    clearZDb.close();
  }
  const emptyZRes = await fetch(`${BASE}/api/zombies`).then((r) => r.json());
  assert(Array.isArray(emptyZRes.zombies) && emptyZRes.zombies.length === 0, `P1-07: empty zombie_bikes returned ${emptyZRes.zombies?.length} records instead of 0`);
  const homeEmptyZ = await fetch(`${BASE}/`).then((r) => r.text());
  assert(homeEmptyZ.includes("暂无公示或暂存车辆"), "P1-07: homepage should show empty zombie state when table is empty");
  assert(!["重点停放区", "未结违停", "待清理僵尸车"].some(label => homeEmptyZ.includes(label)), "Student home excludes management panels");
  console.log("[PASS P1-07] Empty zombie_bikes table returns 0 records cleanly");

  // P2-05 + P2-07 + Clean wording check
  const findHtml = await fetch(`${BASE}/find`).then((r) => r.text());
  assert(findHtml.includes("小智 · 骑迹") && !findHtml.includes("AI 找车"), "P2-05: /find title still contains AI");
  const amapRes = await fetch(`${BASE}/_AMapService/v3/config/district`);
  assert(amapRes.status === 404, `P2-07: retired /_AMapService expected 404, got ${amapRes.status}`);
  const banned = ["失物招领", "寻物", "拾主", "智寻校园", "莆田学院", "交接码", "模拟数据"];
  for (const path of ["/", "/bikes", "/archive", "/find", "/me", "/stats"]) {
    const html = await fetch(`${BASE}${path}`).then((r) => r.text());
    for (const w of banned) assert(!html.includes(w), `${path} contains banned word "${w}"`);
  }
  const service = async (cookie, message) => {
    const res = await fetch(BASE+"/api/agent/service", {method:"POST",
      headers:{cookie,"content-type":"application/json","x-demo-role":cookie===admin?"admin":"loser"},
      body:JSON.stringify({message})});
    assert(res.ok, "service "+res.status);
    return res.json();
  };
  assert((await service(admin,"本月治理月报")).text.includes("结案率"),"monthly report");
  assert((await service(admin,"重复违停")).text.includes("重复关联车辆"),"repeat report");
  assert(!(await service(studentA,"治理月报")).text.includes("重复关联车辆"),"staff report scope");
  assert((await service(admin,"本周哪里违停最多？")).text.includes("本周报告"),"weekly briefing");
  assert((await service(studentA,"我的车不见了")).rows.some(r=>r.href==="/moves?photo=1"),"missing bike lookup");
  assert((await service(studentA,"找不到停车位")).rows.some(r=>r.href?.startsWith("/bikes?tab=zones#pz-")),"parking lookup");
  assert((await service(studentA,"我昨天把车停在弘文楼，今天不见了")).rows.some(r=>r.href==="/moves/"+saved.id),"assistant batch lookup");
  assert(!(await service(studentA,"我在图书馆找不到车")).rows.some(r=>r.href==="/moves/"+saved.id),"place filtering");
  const context = (await service(studentA,"昨天在弘文楼找不到车")).filters;
  const followup = async(message,filters)=> fetch(BASE+"/api/agent/service",{method:"POST",
    headers:{cookie:studentA,"content-type":"application/json"},body:JSON.stringify({message,filters})}).then(r=>r.json());
  const lookup = await service(studentA,"查找车辆");
  assert(lookup.rows[0].href==="/moves?photo=1" && lookup.rows[1].href==="/moves","combined search");
  assert((await followup("昨天停在弘文楼",lookup.filters)).rows.some(r=>r.href==="/moves/"+saved.id),"location after lookup");
  assert((await followup("东区哪里可以停车",lookup.filters)).rows.some(r=>r.href?.startsWith("/bikes?tab=zones#pz-")),"switch from lookup to parking");
  const pendingTickets = await service(admin,"工单跟进");
  assert(pendingTickets.text.startsWith("待处理") && pendingTickets.rows.every(r=>r.detail.includes("待处理")),"pending only");
  for(const range of ["今天","本周","上月","本月"]){
    const reply=await service(admin,range+"待处理工单");
    assert(reply.text.startsWith(range+"新建 · 待处理") && reply.rows.every(r=>r.detail.includes("待处理")),range+" scoped pending");
  }
  assert((await service(admin,"上月逾期工单")).text.startsWith("上月新建 · 满 24"),"overdue before report");
  const east = await followup("那东区呢",context);
  const afternoon = await followup("有没有下午三点以后的",east.filters);
  assert(afternoon.filters.zone==="东区" && !afternoon.filters.place && afternoon.filters.hour===15 && afternoon.filters.from===context.from,"context retained");
  const reports = [];
  for(const cookie of [studentA,studentB]){
    const res = await fetch(BASE+"/api/violations",{method:"POST",headers:{cookie,"content-type":"application/json"},
      body:JSON.stringify({campusPlaceId:"hongwen",violationType:"长期占位",description:"现场记录"})});
    assert(res.ok,"report failed "+res.status);
    reports.push((await res.json()).violation.id);
  }
  const headers = {cookie:admin,"x-demo-role":"admin","content-type":"application/json"};
  const {pairs} = await fetch(BASE+"/api/violations/duplicates",{headers}).then(r=>r.json());
  const pair = pairs.find(p=>reports.includes(p.primary)&&reports.includes(p.duplicate));
  assert(pair,"duplicate missing");
  for (const action of ["merge","resolve"]) {
    const result = await fetch(BASE+"/api/violations/"+pair.primary,{method:"PATCH",headers,
      body:JSON.stringify({action,duplicateId:pair.duplicate})});
    assert(result.ok,"ticket "+action+" "+result.status);
    for (const cookie of [studentA,studentB]) {
      const personal=await fetch(BASE+"/api/violations?scope=mine",{headers:{cookie}}).then(r=>r.json());
      assert(personal.violations.some(v=>v.id===pair.primary && v.status===(action==="merge"?"pending":"resolved")),"personal merged status");
      const progress = await service(cookie,"上报进度");
      assert(progress.rows.some(r=>r.href==="/bikes#"+pair.primary && r.detail.includes(action==="merge"?"待处理":"已结案")),"shared progress");
    }
  }
  console.log("[PASS] service and duplicate workflow");
  const ticket = async()=> (await (await fetch(BASE+"/api/violations",{method:"POST",
    headers:{cookie:studentB,"content-type":"application/json"},
    body:JSON.stringify({campusPlaceId:"hongwen",violationType:"堵通道"})})).json()).violation.id;
  const mine=async cookie=>(await (await fetch(BASE+"/api/violations?scope=mine",{headers:{cookie}})).json()).violations;
  const migrationBike=(await (await fetch(BASE+"/api/bikes",{method:"POST",headers:{cookie:studentA,"content-type":"application/json"},body:bikePayload})).json()).bike;
  const linked = await ticket(), untouched = await ticket();
  assert((await mine(studentB)).some(v=>v.id===linked) && !(await mine(studentA)).some(v=>v.id===linked),"personal violation progress");
  assert((await fetch(BASE+"/api/violations/"+linked,{method:"PATCH",headers,
    body:JSON.stringify({action:"notify",linkedBikeId:migrationBike.id})})).ok,"notify linked");
  const batch2={...batch,detail:"东侧",ticketIds:[linked]};
  assert((await postBatch(admin,{...batch2,ticketIds:[linked,"invalid"]})).status===409,"stale selection");
  const published=await (await postBatch(admin,batch2)).json();
  assert(published.id && !published.bikeIds,"batch closed");
  const current=await fetch(BASE+"/api/violations").then(r=>r.json());
  assert(current.violations.find(v=>v.id===linked).status==="resolved" &&
    current.violations.find(v=>v.id===untouched).status==="pending","selective close");
  const profile=async cookie=>fetch(BASE+"/api/me",{headers:{cookie}}).then(r=>r.json());
  assert((await profile(studentA)).alerts.some(a=>a.href==="/moves/"+published.id),"owner notice");
  assert(!(await profile(studentB)).alerts.length,"separate profiles");
  const edit=(action,revision)=>fetch(BASE+"/api/relocations",{method:"PATCH",headers,
    body:JSON.stringify({id:published.id,action,revision,reason:"清理",count:2,destination:"更正位置"})});
  const corrected=await (await edit("correct",published.publishedAt)).json();
  assert(corrected.updatedAt && (await profile(studentA)).alerts.some(a=>a.detail.includes("更正位置")),"revision persisted");
  assert((await edit("withdraw",published.publishedAt)).status===409,"revision conflict");
  const ended=await (await edit("end",corrected.updatedAt)).json();
  assert(ended.ended && !(await profile(studentA)).alerts.length,"ended");
  assert((await edit("withdraw",ended.updatedAt)).ok && (await fetch(BASE+"/moves/"+published.id)).status===404,"withdrawn");
  const another=await ticket();
  const separated=await fetch(BASE+"/api/violations/"+untouched,{method:"PATCH",headers,body:JSON.stringify({action:"separate",duplicateId:another})});
  assert(separated.ok,"record separation");
  const freshPairs=await fetch(BASE+"/api/violations/duplicates",{headers}).then(r=>r.json());
  assert(!freshPairs.pairs.some(p=>[p.primary,p.duplicate].includes(untouched)&&[p.primary,p.duplicate].includes(another)),"separate survives reload");
  console.log("[PASS] batch lifecycle and linked reports");
  const operations = BASE+"/api/admin/operations";
  const dispatch = (action,ids,batch,note,cookie=admin) => fetch(operations,{
    method:"POST",headers:{...headers,cookie},body:JSON.stringify({action,ids,batch,note})
  });
  assert((await fetch(operations,{headers:{cookie:studentA}})).status===403,"management only");
  const proposed=await service(admin,"安排巡查任务");
  assert(proposed.rows.some(r=>r.href?.startsWith("/manage?view=patrol&plan=")),"patrol preview");
  const competing = await Promise.all([dispatch("claim",[untouched]),dispatch("claim",[untouched],undefined,undefined,studentB)]);
  assert(competing.map(r=>r.status).sort().join(",")==="200,409","only one dispatch");
  const who=competing[0].ok?admin:studentB;
  const firstBatch=(await competing.find(r=>r.ok).json()).batch;
  assert((await dispatch("claim",[another,untouched])).status===409,"batch conflict");
  assert((await dispatch("release",[untouched],firstBatch,undefined,who)).ok,"release patrol");
  const nextBatch=await (await dispatch("claim",[untouched,another])).json();
  assert(nextBatch.count===2,"atomic patrol batch");
  assert((await dispatch("finish",[untouched],firstBatch,"旧反馈")).status===409,"outdated patrol");
  assert((await dispatch("finish",[untouched],nextBatch.batch,"巡查内部记录")).ok,"submit field result");
  const desk=await fetch(operations,{headers}).then(r=>r.json());
  const checked=desk.tickets.find(t=>t.id===untouched);
  assert(checked.status==="pending" && checked.history.at(-1).note==="巡查内部记录","feedback persists independently");
  const record=desk.fleet.find(b=>b.id===migrationBike.id);
  assert(record.counts.违停===1 && record.counts.挪车===1 && record.events.length<=3 && !("zone" in record),"grouped bike history");
  const filteredHistory=await fetch(operations+"?bike="+migrationBike.id+"&kind="+encodeURIComponent("挪车"),{headers}).then(r=>r.json());
  assert(filteredHistory.total===1 && filteredHistory.events[0].steps.length>=3,"one ticket includes notification and resolution");
  assert(record && !record.student && /^[A-F0-9]{10}$/.test(record.ownerCode) && !record.ownerId,"anonymous vehicle owner");
  assert(desk.fleet.some(b=>b.id===migrationBike.id && b.events.some(e=>e.steps.some(step=>step.title.includes("已结案")))),"bike history");
  assert(!JSON.stringify(desk).includes("frameNumber") && !JSON.stringify(desk).includes("operator"),"management fields");
  assert(!(await fetch(BASE+"/api/violations").then(r=>r.text())).includes("巡查内部记录"),"private feedback");
  console.log("[PASS] admin fleet, concurrent patrol, batch rollback, field feedback");
  console.log("[PASS ALL] Governance API smoke & P1/P2 regression suite passed!");
} finally {
  server.kill();
  prodServer.kill();
  await new Promise((r) => setTimeout(r, 400));
  rmSync(tempDir, { recursive: true, force: true });
}
