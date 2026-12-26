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

  // H2: Production mode rejects demo admin without server token, accepts valid token
  const prodStudent = await createSession(PROD_BASE);
  const prodDeny = await fetch(`${PROD_BASE}/api/admin/diagnostics`, {
    headers: { cookie: prodStudent, "x-demo-role": "admin" },
  });
  assert(prodDeny.status === 403, `H2: expected 403 without admin token, got ${prodDeny.status}`);
  const prodAllow = await fetch(`${PROD_BASE}/api/admin/diagnostics`, {
    headers: { cookie: prodStudent, "x-demo-role": "admin", "x-admin-token": "test-prod-admin-secret-01" },
  });
  assert(prodAllow.status === 200, `H2: expected 200 with valid admin token, got ${prodAllow.status}`);
  console.log("[PASS H2] Production mode enforces server-side admin token");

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
  console.log("[PASS H3 & H4] Strict notify requires verified bike & repeat notify stays notified");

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

  // M2: Student B homepage shows only Student B's own pending move count (1 demo), NOT Student A's violation reminder
  assert(homeHtml.includes("你的名下有 1 条待响应挪车提醒"), "M2: homepage move count should match personal archive (1)");
  console.log("[PASS M2] Homepage personal pending move count matches student archive");

  // M1: Zombie bike strict forward-only adjacent transitions
  const zCreated = (await fetch(`${BASE}/api/zombies`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: studentA },
    body: JSON.stringify({ title: "测试僵尸车", campusPlaceId: "linlu-8" }),
  }).then((r) => r.json())).zombie;
  const zSkip = await fetch(`${BASE}/api/zombies/${zCreated.id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json", cookie: admin, "x-demo-role": "admin" },
    body: JSON.stringify({ stage: "cleared" }),
  });
  assert(zSkip.status === 409, `M1: skip reported->cleared expected 409, got ${zSkip.status}`);
  for (const stage of ["public_notice", "impounded", "cleared"]) {
    const res = await fetch(`${BASE}/api/zombies/${zCreated.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json", cookie: admin, "x-demo-role": "admin" },
      body: JSON.stringify({ stage }),
    });
    assert(res.ok, `M1: valid transition to ${stage} failed`);
  }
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

  // M4: Unified Student perspective publishes found bike, sees review under role=loser, completes no-code claim
  const pubFound = (await fetch(`${BASE}/api/items`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: studentA, "x-demo-role": "loser" },
    body: JSON.stringify({
      type: "found", title: "银灰美利达山地车", category: "山地车", color: "银色",
      campusPlaceId: "library", location: "图书馆", locationDetail: "东侧车棚",
      occurredAt: new Date().toISOString(), description: "图书馆东侧发现一辆银灰山地车。",
      secretHint: "车架号后四位6688", contactInfo: "13966668888",
    }),
  }).then((r) => r.json())).item;

  await fetch(`${BASE}/api/claims`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: studentB, "x-demo-role": "loser" },
    body: JSON.stringify({ action: "submit", itemId: pubFound.id, evidence: "车架号后四位是6688", contactInfo: "13866668888" }),
  });
  const meStudentA = await fetch(`${BASE}/api/me`, { headers: { cookie: studentA, "x-demo-role": "loser" } }).then((r) => r.json());
  const review = meStudentA.reviews.find((r) => r.item.id === pubFound.id);
  assert(review, "M4: student A should see claim review under unified loser role");
  const approveRes = await fetch(`${BASE}/api/claims/${review.id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json", cookie: studentA, "x-demo-role": "loser" },
    body: JSON.stringify({ action: "approve" }),
  });
  assert(approveRes.ok, `M4: unified student approve failed ${approveRes.status}`);
  const handedRes = await fetch(`${BASE}/api/claims/${review.id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json", cookie: studentA, "x-demo-role": "loser" },
    body: JSON.stringify({ action: "handed" }),
  });
  assert(handedRes.ok, `M4: unified student handed failed ${handedRes.status}`);
  const receivedRes = await fetch(`${BASE}/api/claims`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: studentB, "x-demo-role": "loser" },
    body: JSON.stringify({ action: "received", itemId: pubFound.id }),
  }).then((r) => r.json());
  assert(receivedRes.phase === "resolved", "M4: unified student no-code handoff did not resolve");
  console.log("[PASS M4] Unified Student perspective publishes found bike, reviews claim & resolves without hidden role");

  // Clean wording check
  const banned = ["失物招领", "寻物", "拾主", "智寻校园", "莆田学院", "交接码", "模拟数据"];
  for (const path of ["/", "/bikes", "/archive", "/find", "/me", "/stats"]) {
    const html = await fetch(`${BASE}${path}`).then((r) => r.text());
    for (const w of banned) assert(!html.includes(w), `${path} contains banned word "${w}"`);
  }
  console.log("[PASS ALL] Governance API smoke & regression suite passed!");
} finally {
  server.kill();
  prodServer.kill();
  await new Promise((r) => setTimeout(r, 400));
  rmSync(tempDir, { recursive: true, force: true });
}
