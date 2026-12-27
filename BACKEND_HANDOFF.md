# 骑迹 · 后端交接速查（BACKEND_HANDOFF）

> 当前分支：`wzk`（`origin/wzk` / `https://github.com/Wzk707/QiJi.git`）  
> 更完整内容见：[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/API.md](docs/API.md) · [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) · [docs/TESTING.md](docs/TESTING.md)  
> 旧版本文档已失效，本文件已重写为当前「骑迹 · PTU 校园自行车管理平台」后端交接。

## 1. 运行与入口

- 启动：`npm ci` → `npm run dev`（默认 `http://localhost:3000`）；生产：`npm run build && npm run start`。
- Node.js：`>=20.9`，推荐 24.x（`node:sqlite` 需要）；Next.js 16 Route Handlers + React 19 + TypeScript 5.9。
- 环境变量：以 `.env.example` 为准；本地 `.env.local` **仅服务器读取，禁止提交/打印**。当前本地实际配置为 `CAMPUS_STORAGE_ENGINE=sqlite`（`data/campus.sqlite`），未配置智谱/百炼 Key，AI 自动降级。
- 健康检查：`GET /api/health`（`ok/storageMode/zhipuConfigured/dashscopeConfigured/itemsCount...`）；详细存储引擎与审计看 `GET /api/admin/diagnostics`（管理员）。

## 2. 数据存储

- 选择逻辑 `src/lib/db/store.ts`：
  - `CAMPUS_STORAGE_ENGINE=json` 强制 JSON；
  - `sqlite`（或设置 `CAMPUS_SQLITE_FILE` / `.sqlite` 后缀路径）启用 SQLite WAL（`BEGIN IMMEDIATE` 单写事务、外键、`busy_timeout=5000`、`synchronous=NORMAL`）；需要 `node:sqlite`；
  - 存储不可写/IO 错误才降级进程内存；业务异常回滚不降级。
- 当前 SQLite Schema 版本 **12**，共 **16 张表**：`schema_migrations`、`items`、`claims`、`point_ledger`、`agent_tasks`、`agent_photo_drafts`、`claim_notices`、`idempotency_keys`、`background_jobs`、`audit_logs`、`bikes`、`parking_violations`、`shared_bikes`、`borrow_records`、`zombie_bikes`、`relocations`。
- 主要业务表：`bikes`（车辆档案/车架号/二维码留言）、`parking_violations`（违停工单/巡查/证据）、`zombie_bikes`（四阶段+提前暂存）、`relocations`（迁移公告及修正历史）；`items/claims` 为旧兼容数据模型，仍被部分接口、评估与迁移校验使用。
- 备份/迁移：`npm run db:migrate`、`npm run db:backup`（备份 `backup` / 离线恢复 `restore --offline-confirmed`）、`npm run embedding:backfill`。

## 3. 鉴权与安全边界

- 会话：`POST /api/session` 建立随机 `campus_demo` HttpOnly Cookie（64 hex）。
- 角色：`x-demo-role: loser | finder | admin`（UI 使用 `loser/admin`；`finder` 旧兼容）。
- 正式模式：`CAMPUS_DEMO_MODE=false` 时管理员请求需 `x-admin-token` 或 `x-campus-reset-token`，与 `CAMPUS_ADMIN_TOKEN || CAMPUS_RESET_TOKEN` 常量时间比对；`/api/admin/reset` 始终校验管理员凭据。
- 公开字段白名单：车辆公开页仅返回 `id, brand, vehicleType, color, imageUrl, createdAt`；绝不公开 `frameNumber/contactInfo/secretHint/privatePlace/privateTime/reporterId/ownerId/embedding/photoVector/sceneVector/vectors/earlyTransfer`。违停/僵尸车/迁移摘要分别由 `publicViolation/publicZombie/summary` 过滤。
- 限流/校验/幂等/审计/Outbox 见 `src/lib/domain/*` 与 `src/app/api/_*.ts`。

## 4. 核心业务规则

- **违停工单**：`pending → notified → resolved`；通知必须先绑定核实车辆，已通知后同车幂等、换车 409；管理员结案时关联未响应提醒标 `admin_closed`；车主确认只关精确关联的 `notified` 工单。疑似重复按同地点/同类型/≤10 分钟判定，有巡查历史不可合并。
- **僵尸车**：严守 `reported → public_notice → impounded → cleared`；`public_notice` 写入 7 天公示截止；未到期提前暂存必须填 `reason` 并写 `earlyTransfer`；`cleared` 终态不可回退。管理端 `impounded` 操作「上报已清理」调用 `PATCH /api/zombies/[id] { stage: "cleared" }` 并持久化。列表未清理在前、`cleared` 最后。
- **迁移公告**：发布校验照片 1–3 张、已发生时间、数量等；可同时结案同地点未结违停工单；`PATCH` 需版本号 `revision` 做乐观并发控制；撤回/结束/更正的可见性与提醒规则见 `docs/ARCHITECTURE.md`；照片检索仅近 90 天未结束/未撤回公告。
- **旧兼容接口**：`GET/POST /api/claims` 返回 410，`PATCH /api/claims/[id]` 返回 410（`GET` 该路径为 405）；`/api/items*` 仍被 `verify:live`、`eval:ai`、种子与迁移校验依赖，删除前必须同步清理脚本与旧类型。

## 5. AI 接入现状

- 智谱：`ZHIPU_API_KEY` → `src/lib/ai/provider.ts`；`/api/agent/service` 先规则匹配，只有规则全未命中时才调用模型从白名单选工具，结果由本地数据模板生成；`/api/agent` 多轮 AI 对话链路存在但当前 UI 未使用；`/api/ai/analyze-image`、`/api/ai/match` 当前也无页面直接调用。
- 百炼：`DASHSCOPE_API_KEY` → `src/lib/ai/embedding.ts`，用于违停相似/车辆照片/迁移公告检索/相似车辆提醒与 seed 向量缓存；失败/无 Key 退回标签/规则/完全同图。
- 当前本地 Key 未配置，`/api/health` 显示 `zhipuConfigured:false`、`dashscopeConfigured:false`。要实现真正自由对话的小智需后续改造（见 `docs/HANDOFF.md` 第 9 节）。

## 6. 脚本与验证

- 常用：`npm run typecheck`、`npm run lint`、`npm test`、`npm run test:ui`（先停 dev）、`npm run build`、`npm run test:api`、`npm run test:enterprise`、`npm run eval:ai`、`npm run check:deploy`、`npm run verify:live -- <URL>`、`npm run demo:rehearse`、`npm run package:source`。
- 详细测试矩阵与隔离库说明见 [docs/TESTING.md](docs/TESTING.md)。
- 已知开发注意事项：`test:ui` 与本地 `npm run dev` 共享 Next 16 dev 锁，跑 UI 测试前先停 dev；Playwright 在 Windows 默认用 Edge channel；旧 `docs/` 下除新文档外均为 legacy 文档，不要参考其接口描述。
