// All diagnostics are local messages. Never echo a URL argument, header or response body.
class CheckFailure extends Error {}

function check(condition, message) {
  if (!condition) throw new CheckFailure(message);
}

function serviceOrigin(args) {
  let url;
  try {
    url = new URL(args[0] ?? "http://127.0.0.1:3000");
  } catch {
    // Report usage below without including the invalid input.
  }
  check(args.length <= 1 && url && ["http:", "https:"].includes(url.protocol)
    && !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash,
  "请提供站点根地址，例如 npm run verify:live -- http://127.0.0.1:3030");
  return url.origin;
}

const isCount = n => Number.isSafeInteger(n) && n >= 0;
const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);

function health(data) {
  const counts = ["itemsCount", "embeddedCount", "openCount", "resolvedCount"];
  const flags = ["zhipuConfigured", "dashscopeConfigured", "resetEnabled"];
  const allowed = new Set(["ok", "storageMode", ...counts, ...flags]);
  check(isObject(data) && Object.keys(data).every(key => allowed.has(key)) && data.ok === true
    && counts.every(key => isCount(data[key])) && flags.every(key => typeof data[key] === "boolean")
    && ["file", "memory"].includes(data.storageMode), "健康响应不符合公开字段契约");
  check(data.embeddedCount <= data.itemsCount && data.openCount + data.resolvedCount <= data.itemsCount,
    "健康计数超出物品总数");
  const coverage = `向量覆盖 ${data.embeddedCount}/${data.itemsCount}`;
  check(data.itemsCount > 0 && data.embeddedCount === data.itemsCount, coverage + "，请核对演示数据");
  return coverage + "，存储 " + data.storageMode;
}

function items(data) {
  check(isObject(data) && Array.isArray(data.items) && data.total === data.items.length
    && data.items.every(item => isObject(item) && typeof item.id === "string" && typeof item.title === "string"),
  "物品列表结构或总数异常");
}

function stats(data) {
  check(isObject(data) && isCount(data.totalItems) && isCount(data.resolvedCount) && data.resolvedCount <= data.totalItems
    && data.resolveRate === (data.totalItems ? data.resolvedCount / data.totalItems : 0), "看板总数或寻回率异常");
  for (const group of [data.byLocation, data.byCategory]) {
    check(isObject(group) && Object.values(group).every(isCount)
      && Object.values(group).reduce((sum, n) => sum + n, 0) === data.totalItems, "看板分布与总数不一致");
  }
}

async function verify(origin) {
  let hasHongwen = false;
  const routes = [
    ["/api/health", health],
    ["/api/relocations", data => {
      check(isObject(data) && Array.isArray(data.notices) &&
        data.notices.every(n=>isObject(n) && typeof n.id==="string" && isCount(n.count) && n.count>0 &&
          !("vectors" in n || "before" in n || "after" in n)), "迁移公告摘要异常");
      return `公告 ${data.notices.length} 批`;
    }],
    ["/api/items", data => {
      items(data);
      hasHongwen = data.items.some(item => item.campusPlaceId === "hongwen");
    }],
    ["/api/items?campusPlaceId=hongwen", data => {
      items(data);
      check((!hasHongwen || data.total > 0) && data.items.every(item => item.campusPlaceId === "hongwen"),
        "弘文楼筛选结果与广场不符");
    }],
    ["/api/stats", stats],
    ["/api/parking-zones", data => {
      check(isObject(data) && Array.isArray(data.zones) && data.zones.length > 0, "停放区列表异常");
      return `停放区 ${data.zones.length} 个`;
    }],
    ["/api/zombies", data => {
      check(isObject(data) && Array.isArray(data.zombies) && data.zombies.length > 0, "僵尸车列表异常");
      return `僵尸车台账 ${data.zombies.length} 条`;
    }],
    ...["/", "/moves", "/bikes", "/archive", "/find", "/agent", "/publish", "/stats", "/me"].map(path => [path]),
  ];
  let passed = 0;
  for (const [path, validate] of routes) {
    try {
      const response = await fetch(new URL(path, origin), {
        method: "GET", credentials: "omit", redirect: "manual", signal: AbortSignal.timeout(10_000),
      });
      if (path === "/publish") {
        const location = response.headers.get("location");
        await response.body?.cancel();
        check([307,308].includes(response.status) && location && new URL(location,origin).href === new URL("/moves",origin).href,
          "旧发布入口未正确跳转到迁移公告");
        console.log("[通过] GET /publish → /moves");
        passed++;
        continue;
      }
      if (response.status !== 200) {
        await response.body?.cancel();
        throw new CheckFailure(`HTTP ${response.status}`);
      }
      const mime = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
      check(mime === (validate ? "application/json" : "text/html"), "响应类型异常");
      let detail;
      if (validate) detail = validate(await response.json());
      else check((await response.text()).includes("骑迹"), "未识别到骑迹页面");
      console.log(`[通过] GET ${path}${detail ? "　" + detail : ""}`);
      passed++;
    } catch (error) {
      const message = error instanceof CheckFailure ? error.message : "连接失败、请求超时或响应无法解析";
      console.error(`[失败] GET ${path}　${message}`);
    }
  }
  console.log(`只读验收通过 ${passed}/${routes.length} 项。`);
  if (passed !== routes.length) process.exitCode = 1;
}

try {
  await verify(serviceOrigin(process.argv.slice(2)));
} catch (error) {
  console.error(error instanceof CheckFailure ? error.message : "只读验收未能完成");
  process.exitCode = 1;
}
