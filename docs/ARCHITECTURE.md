# 骑迹 · 系统架构与实现说明

> 适用分支：`wzk`（当前磁盘代码）。接口速查见 [API.md](API.md)，部署见 [DEPLOYMENT.md](DEPLOYMENT.md)，UI 规范见 [UI_GUIDELINES.md](UI_GUIDELINES.md)。

## 1. 总览

- **形态**：单一 Next.js 16 App Router 应用，页面、API Route Handlers、数据访问、AI 调用与脚本都在同一仓库。
- **运行环境**：Node.js `>=20.9`（推荐 24.x，SQLite 依赖内置 `node:sqlite`）；前端 React 19 + TypeScript 5.9 + Tailwind CSS v4；图像处理 `sharp`，二维码 `qrcode` + 原生 `BarcodeDetector` / `jsqr` Worker。
- **架构分层**：

```mermaid
flowchart TD
  UI["浏览器页面 / 客户端组件"] --> API["Next.js Route Handlers<br/>src/app/api"]
  API --> MW["横切：会话 · 限流 · 校验 · 幂等 · 审计 · 遥测"]
  API --> DOMAIN["领域逻辑<br/>governance-report / parking-zones / duplicate-report / monthly-pdf"]
  API --> AI["AI 能力<br/>ZHIPU 文本/视觉 · DASHSCOPE 768 维向量"]
  API --> STORE["src/lib/db/store.ts<br/>存储选择、事务、降级"]
  STORE --> SQLITE[("SQLite WAL · Schema v12")]
  STORE --> JSON[("JSON 文件 · 原子替换")]
  STORE -.-> MEM[("进程内存 · 降级")]
  AI --> ZHIPU["智谱 glm-4-flash / glm-4v-flash"]
  AI --> DASHSCOPE["百炼 tongyi-embedding-vision-flash"]
```

## 2. 页面与组件职责

| 路由 | 组件 / 页面 | 说明 |
| :--- | :--- | :--- |
| `/` | `HomeWorkbench` | 学生端核心入口、挪车提醒、最新迁移公告、僵尸车公示/暂存；管理员端治理工作台（待处理违停 + 待清理僵尸车）、今日待办、未结违停、重点停放区、月报、迁移公告入口 |
| `/archive` | `BikeArchiveHub` | 车辆登记、二维码贴纸、挪车确认、注销；管理员可查看全校车辆档案 |
| `/bikes` | `BikesHub` | 违停上报/治理、僵尸车四阶段台账、停放区统计；`?tab=zombies\|zones`、`?report=1&kind=&place=&note=` |
| `/bikes/[id]` | `BikePublicView` | 扫码公开车辆页，仅展示公开字段与挪车留言入口 |
| `/moves`、`/moves/[id]` | `Moves`、详情页 | 迁移公告筛选/照片找车/发布；管理员更正、结束、撤回 |
| `/agent`、`/find` | `ServiceAssistant` | 小智服务助手；`/find` 为车辆去向入口 |
| `/manage` | `OperationsDesk` | 管理员工作台：巡查任务（`view=patrol`）、车辆档案/单车历程（`view=fleet`）、治理月报（`view=report`，`period=previous` 上月） |
| `/stats` | `StatsAdminGate` + 看板 | 管理员门禁 + 核心治理指标、热点排行、近七日趋势、三区分布 |
| `/me` | `MyCampusPage` | 学生个人汇总/迁移提醒；管理员快捷入口、系统状态、遥测与审计 |
| `/publish`、`/items/[id]` | 服务端重定向 | 兼容入口，重定向至 `/moves` |

**关键组件**：`demo-shell.tsx`（角色 Context、顶栏 `RoleSwitcher`、桌面/移动导航）、`confirm-dialog.tsx`（全站确认弹窗）、`bike-scanner.tsx` + `qr-decoder.worker.ts`（扫码）、`bike-qr-code.tsx`、`bike-photo.tsx`、`bike-history.tsx`、`management-layout.tsx`、`campus-zone-map.tsx`、`stats-gate.tsx`、`stats-admin-link.tsx`、`item-card.tsx`（目前仅导出 `formatCampusDate`）。

## 3. 数据层（`src/lib/db`）

### 3.1 存储引擎选择（`store.ts`）

优先级：`CAMPUS_STORAGE_ENGINE=json` 强制 JSON；否则 `=sqlite`、设置 `CAMPUS_SQLITE_FILE` 或 `CAMPUS_DATA_FILE` 以 `.sqlite/.sqlite3/.db` 结尾时尝试 SQLite，且要求 `node:sqlite` 可用，否则退回 JSON。

- 默认数据目录：本地 `data/`（Vercel 为 `tmpdir()/zhixun-campus`）；默认文件 `data/campus.sqlite` / `data/campus.json`。
- **SQLite**：`busy_timeout=5000`、`journal_mode=WAL`、`synchronous=NORMAL`、`foreign_keys=ON`；启动按 `schema_migrations` 执行迁移，已有迁移先 `quick_check`；写操作使用 `BEGIN IMMEDIATE` 单写事务，事务内重读最新快照；`writeSnapshotLocked` 按行对比基线快照，只对新增/变更/删除的行执行 upsert 或 delete（不再整表 DELETE 后全量重写）；`readSnapshot` 基于 `PRAGMA data_version` 缓存从数据库重读并归一化的快照（返回 `structuredClone` 隔离副本，本连接任意事务提交或回滚后失效）；业务回调异常原样抛出回滚，不会误降级，仅在 SQLite/文件 I/O 故障时 `switchToMemory()`。
- **JSON**：临时文件 + 原子替换，文件权限 `0600`；仅文件 I/O 失败时降级为进程内存，JSON 解析/格式错误会显式抛出而不会静默切到内存副本。
- **空 SQLite 初始化**：优先导入同目录兼容 JSON（`version=1`、`items`/`claims` 为数组且 `items.length>0`），否则使用 `seed.ts` 种子；同时同步 `seed-embeddings.json` 缓存。
- **历史兼容**：`restoreClaimState()` 仍处理旧 64 位会话/actor ID、旧 `automatic` claims 与 `verifying` 状态；`agentTasks` 最多保留 50 条、`claimNotices` 最多 200 条。
- `storageMode()` 返回 `file | memory`；诊断接口可看到 `engine`、`schemaVersion`、`journalMode`。

### 3.2 SQLite Schema（当前 v12，共 16 张表）

`SQLITE_MIGRATIONS` 共 12 个版本：

- 基础表：`schema_migrations`、`items`、`claims`、`point_ledger`（旧兼容）、`agent_tasks`、`agent_photo_drafts`、`claim_notices`（历史命名，实际仍承担站内通知持久化）、`idempotency_keys`、`background_jobs`、`audit_logs`
- 骑迹业务表：`bikes`、`parking_violations`、`shared_bikes`、`borrow_records`（历史结构/兼容测试仍在）、`zombie_bikes`、`relocations`
- 关键迁移：v7 僵尸车与违停三态/关联字段；v9 `parking_violations.evidence_json`；v10 `relocations`；v11 `relocations.revision` + `bikes.scene_vector`；v12 `zombie_bikes.early_transfer_json`。

> `GET /api/health` 中的 `itemsCount`、`openCount`、`resolvedCount` 等统计的是 `items` 集合，**不是 bikes 数量**。

### 3.3 迁移与备份

- `npm run db:migrate` → `scripts/migrate-json-to-sqlite.ts`：默认 `data/campus.json → data/campus.sqlite`；目标存在先 `VACUUM INTO` 生成 `.bak`；迁移后做 SQLite 完整性、逐字段深度对比与向量余弦校验；支持 `--verify-only`、`--from`、`--to`。
- `npm run db:backup` → `scripts/db-backup.mjs`：`backup` 默认输出到 `backups/`，SQLite 使用 `VACUUM INTO` 并校验 `quick_check`，同时复制 `seed-embeddings.json`，输出计数与 sha256；`restore --offline-confirmed --from <file> --to <target>` 必须人工停服并确认，保留 `.pre-restore.bak` 并清理旧 `-wal/-shm`。
- `npm run embedding:backfill`：为缺向量的演示 items 补算向量（需 `DASHSCOPE_API_KEY`）。

## 4. 业务规则摘要

### 4.1 违停与挪车

- `pending → notified → resolved`；管理员 `notify` 必须绑定已核实登记车辆，已通知后同一车辆重复通知幂等、更换车辆返回 409；成功创建带 `violationId` 的 `move_request` 消息。
- 管理员 `resolve` 结案时把关联且仍为 `pending` 的挪车提醒标记为 `admin_closed`；车主确认「我已挪走」只关闭精确关联且 `notified` 的工单，重复确认幂等。
- 疑似重复工单：两条均 `pending`、同地点、同类型、创建时间差 ≤10 分钟、未被 `separateIds` 排除；同照片或图片向量相似度 ≥75 给出相似原因，否则仅按时间地点提示；有巡查历史（`patrol`）的工单不允许合并，合并后 `reports` 合并入主单并保留上报次数；`separate` 双向记录。
- 管理员 `/api/violations/duplicates` 仅扫描 `pending`，最多返回 30 对。

### 4.2 僵尸车四阶段

- 严格单向：`reported → public_notice → impounded → cleared`，跳级或回退均 409，`cleared` 为终态不可变更。
- 进入 `public_notice` 时若没有 `noticeUntil`，自动设为当前时间 + 7 天。
- 进入 `impounded` 时若 `noticeUntil` 缺失/不可解析/尚未到期，必须填写 `reason`，否则 409 `notice_active`；写入 `earlyTransfer { reason, at, operator }`，公开接口只暴露 `early` 脱敏信息给管理员。
- 管理端 `impounded` 操作按钮「上报已清理」，确认后 `PATCH /api/zombies/[id] { stage: "cleared" }`，数据库 `stage` 持久化为 `cleared`、更新 `updatedAt`。
- 列表排序：`GET /api/zombies` 与 `/bikes?tab=zombies` 均把未清理（`reported/public_notice/impounded`）排在前面，`cleared` 排在最后。
- 公开字段不含 `reporterId`、`earlyTransfer`；`scope=student` 仅返回公示中/暂存中或本人上报；`scope=admin` 需管理员身份并附带脱敏 `early.staff`。

### 4.3 迁移公告

- 创建需有效 `placeId`、`count 1–9999`、`movedAt` 不晚于当前时间、`destination`/`reason` 必填、前后照片各 1–3 张；重复提交且 `ticketIds` 相同返回原摘要，否则 409。
- 可同时结案同地点未结违停工单：关联工单必须是未结且同地点，结案时写备注并将待处理挪车消息置为 `admin_closed`；已核实关联车辆数不得超过公告 `count`。
- `GET /api/relocations` 仅返回未撤回摘要（不含图片/向量/内部 ID/历史）；`PATCH` 的 `correct/end/withdraw` 需匹配 `revision`（`updatedAt ?? publishedAt`）否则 409；`withdraw` 后详情 404、列表隐藏；`ended` 后详情仍可见但隐藏取车地点；`correct` 数量不得少于已关联车辆数；操作追加 `history`，不自动重开已结工单。
- 照片检索：仅检索未撤回、未结束且近 90 天的公告；同图直接 98 分；有 Key 且有向量时同模态校准 ≥60 取前 5；无 Key 只做完全相同照片匹配。
- `moveAlerts()` 跳过 `ended`；已关联 `bikeIds` 的车辆在公告撤回后仍提醒；非关联车辆需 `sceneVector` 与批次向量相似度 ≥85 且 `movedAt >= max(bike.createdAt, now-90d)`。

### 4.4 公开字段白名单

- **公开车辆**（`/api/bikes/[id]` 与公开页）：`id, brand, vehicleType, color, imageUrl, createdAt`；车主/管理员列表额外 `sceneReady, maskedFrameNumber, messages`。任何接口不公开 `frameNumber`、`ownerId`。
- **公开违停**：`id, reportCount, campusPlaceId, locationLabel, violationType, description, imageUrl, status, linkedBikeId, notifiedAt, resolutionNote, createdAt, resolvedAt`；剔除 `reporterId, patrol, photoVector, reports, separateIds`。
- **公开僵尸车**：`id, title, campusPlaceId, locationLabel, description, imageUrl, stage, noticeUntil, createdAt, updatedAt`；剔除 `reporterId, earlyTransfer`。
- **公开迁移摘要**：`id, placeId, detail, destination, count, reason, movedAt, publishedAt, updatedAt, ended, withdrawn`；剔除照片、向量、`ticketIds/bikeIds/history`。
- **公开 items**：`publicItem()` 剔除 `ownerId, embedding, secretHint, privatePlace, privateTime, contactInfo`；`found` 类型额外隐藏 `locationDetail/color/tags`，标题/描述若泄露私密线索则替换为类别占位，`canVerify` 恒为 false。

### 4.5 鉴权模型

- `CAMPUS_DEMO_MODE` 仅当 `trim().toLowerCase() === "false"` 为正式模式，其余默认演示模式。
- `POST /api/session` 生成 64 位 hex 随机 `campus_demo` Cookie（HttpOnly、SameSite=Lax、HTTPS 或 `x-forwarded-proto=https` 时 Secure、90 天）；缺会话返回 401。
- `actor()` 读取 `x-demo-role`，允许 `loser | finder | admin`（UI 只用 `loser/admin`，`finder` 为旧兼容）；正式模式管理员还需 `x-admin-token` 或 `x-campus-reset-token`，与 `CAMPUS_ADMIN_TOKEN || CAMPUS_RESET_TOKEN` 经 SHA-256 后常量时间比对。
- `/api/admin/reset` 始终需要管理员凭据；`/stats` 正式模式下无凭据先显示门禁页，不读取指标。
- 待改进：学生身份仍为客户端 `x-demo-role` + Cookie 自声明，无真实统一身份认证；正式模式下客户端残留 admin 角色可能先渲染管理 UI 再被 API 403。

## 5. 横切能力（`src/lib/domain`）

- `idempotency.ts`：`Idempotency-Key`（8–128 位），键与规范化载荷 SHA-256；24h 重放原响应并带 `X-Idempotent-Replay: true`，同键异载荷 409；SQLite 租约 30s、`owner_token` 防并发；JSON/内存回退。
- `jobs.ts`：事务型 Outbox `background_jobs`，30s 租约 worker，最多 5 个/轮，指数退避（最大 60s，3 次后 `failed`）；写入前校验内容指纹与租约归属；主要处理向量补算。
- `audit.ts`：审计日志（操作者 ID 脱敏、字段黑名单过滤，内存环形缓冲 100 条）。
- `telemetry.ts`：内存 HTTP P50/P95、AI 成功/降级计数；`/api/admin/diagnostics` 汇总。
- `actor-key.ts`：原始 64 位 Cookie → 32 位操作者键，支持旧 ID 幂等迁移。
- 请求中间件：统一 `{ error: { code, message, requestId } }` 与 `X-Request-Id`；JSON 32KB 上限、含图约 3.5MB；图片魔数校验；AI 写接口 60s 滑动窗口（session 45 / IP 180），治理写接口独立限额，超限 429 + `Retry-After`。

## 6. AI 能力

### 6.1 智谱（`src/lib/ai/provider.ts`）

- 环境变量：`ZHIPU_API_KEY`（唯一必需开关）、`AI_BASE_URL`（默认 `https://open.bigmodel.cn/api/paas/v4`）、`AI_VISION_MODEL`（默认 `glm-4v-flash`）、`AI_TEXT_MODEL`（默认 `glm-4-flash`）。
- 文本/视觉超时 7s/10s，强制 JSON 输出，失败/无 Key 返回 `undefined` 并记录遥测降级。
- 使用位置：
  - `/api/agent/service`：先关键词/规则匹配工具（挪车提醒、车辆去向、违停上报、治理月报、重复违停、重点巡查、逾期工单、本周报告、公示到期等）；**只有规则全部未命中时**才调用模型从白名单选一个工具名；返回内容由本地业务数据模板生成，模型不能生成查询或链接。
  - `/api/agent`（`agent-dialogue.ts`）：多轮对话、意图/字段抽取、自然回复、防注入与输出脱敏；当前页面未接入，`api-client.ts` 保留 `agentTurn/agentTask` 但无组件引用。
  - `/api/ai/analyze-image`：`mode=item` 调 `analyze()` 识别车辆；`mode=violation` 调 `analyzeViolation()`；当前无页面直接调用。
  - `/api/ai/match`：文本/图片检索模糊线索时调 `analyze()`；`itemId` 路径走本地匹配不调智谱。

### 6.2 阿里云百炼（`src/lib/ai/embedding.ts`）

- `DASHSCOPE_API_KEY`；模型固定 `tongyi-embedding-vision-flash`，768 维；图片经 `sharp` 旋转/缩放 ≤1280、白底转 JPEG q78、≤3MB；文本截 1000 字。
- 用途：items/车辆/违停照片向量、迁移公告照片向量与检索、`sceneVector` 相似车辆提醒、重复工单相似度、`seed-embeddings.json` 离线缓存、Outbox 补算。
- 无 Key/失败退回标签、时间、地点、相同照片逻辑；`/api/health` 暴露 `zhipuConfigured/dashscopeConfigured` 布尔状态（不含 Key）。
- 校准公式：同模态 `round(clamp(15 + 210 × (raw - 0.50), 15, 98))`，跨模态 `round(clamp(20 + 300 × raw, 20, 98))`。

## 7. 前端设计系统

已独立成文：[docs/UI_GUIDELINES.md](UI_GUIDELINES.md)。要点：深色主题 Token 全部集中在 `src/app/globals.css` 的 `@theme`；全站自定义确认弹窗；顶部栏视角切换；≤899px 底部悬浮岛；禁止原生弹窗与 `.app-header` 上的 `backdrop-filter/transform/filter`。

## 8. 目录与模块索引

- `src/lib/db/`：`store.ts`（引擎选择/事务/回退）、`sqlite-engine.ts`、`migrations.ts`、`seed.ts`、`seed-embeddings.ts`、`public-governance.ts`、`public-item.ts`、`item-query.ts`、`item-text.ts`、`verification.ts`、`duplicate-report.ts`、`move-alerts.ts`、`json-file.ts`。
- `src/lib/ai/`：`provider.ts`、`analyze.ts`、`embedding.ts`、`embedding-vector.mjs`、`features.ts`、`discovery.ts`、`agent-dialogue.ts`、`agent-tasks.ts`、`agent-safety.ts`。
- `src/lib/` 根：`api-client.ts`、`campus-dashboard.ts`、`governance-report.ts`、`parking-zones.ts`、`monthly-pdf.ts`、`item-photo.ts`。
- `scripts/`：`smoke-api.mjs`、`test-enterprise.mjs`、`eval-ai-matching.ts`、`verify-live.mjs`、`deploy-check.mjs`、`db-backup.mjs`、`migrate-json-to-sqlite.ts`、`backfill-embeddings.ts`、`package-source.mjs`、`rehearse.ts`、`clean-e2e-data.mjs`、`test-dashscope-embedding.mjs`（手工工具，未挂 npm script）。
