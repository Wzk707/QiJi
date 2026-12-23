# 智寻校园 · 架构交接文档（Handoff Architecture）

> **文档状态**：最后核对 2026-12-24｜对应提交 `77995e4`（`feat: store uploads as local files and rate-limit item publishing`）｜适用分支：稳定版主线（当前检出 `wzk`）与 `refactor/springboot-separation` 重构分支｜核对范围：`src/**`、`scripts/**`、`package.json`、`next.config.ts`、`.env.example`；未读取 `.env.local`、`data/` 运行数据或任何密钥｜阅读对象：接手开发 / AI 协作者 / 部署与答辩负责人。线上运行状态、服务器目录与反代配置需线上核实。

## 1. 技术栈与运行时

| 层级 | 当前选型 | 关键参数 / 说明 |
| :--- | :--- | :--- |
| 前端 + 全栈 | Next.js（App Router）+ React + TypeScript | `next ^16.5.3` / `react ^19.2.0` / `typescript ^5.9.0` |
| 样式 | Tailwind CSS v4 + `src/app/globals.css` 自定义 Token | `tailwindcss ^4.3.5`，移动端优先 |
| 图像处理 | `sharp` `0.35.6` | 向量化预处理 JPEG（≤1280px、<3MB）；上传落盘 WebP（≤1600px、≤2MB） |
| 持久化 | 双引擎：Node 原生 SQLite 3 WAL / JSON 文件 | `node:sqlite`，Node `>=20.9`（README 记录验证 v24.14.1；线上版本需核实）；无持久化权限自动降级内存态 |
| 视觉与对话 AI | 智谱 OpenAI 兼容接口 | 识图/看图 `glm-4v-flash`（10s）；文本 `glm-4-flash`（7s）；`temperature 0.2`、`max_tokens 900` |
| 跨模态向量 | 阿里云百炼 DashScope | `tongyi-embedding-vision-flash`，768 维，超时 7s |
| 部署 | 阿里云 ECS + Node 进程 + Web 反向代理 | systemd（`zhixun-campus`）或 PM2，以线上实际为准；数据目录与代码分离（需线上核实） |

## 2. 目录结构

```text
.
├── docs/                                # 交接、契约与部署文档（api-contract.md 若落后于源码以源码为准）
├── public/images/demo/                  # 6 张内置演示物品 WebP 静态图
├── scripts/
│   ├── smoke-api.mjs / test-enterprise.mjs / eval-ai-matching.ts
│   ├── migrate-json-to-sqlite.ts / migrate-images-to-files.ts / backfill-embeddings.ts
│   ├── db-backup.mjs / deploy-check.mjs / verify-live.mjs / package-source.mjs
│   └── test-dashscope-embedding.mjs     # 手动调试百炼输入输出（不属门禁）
└── src/
    ├── app/
    │   ├── page.tsx / search/page.tsx / agent/page.tsx / publish/page.tsx
    │   ├── items/[id]/page.tsx / items/[id]/matches/page.tsx / stats/page.tsx / me/page.tsx
    │   ├── uploads/[...path]/route.ts   # 读取 uploads 图片（安全路径、2MB 上限、1 年 immutable 缓存）
    │   └── api/                         # 14 个 /api 路由文件（19 个 HTTP 方法）
    │       ├── _http.ts / _session.ts / _validation.ts / _items.ts
    │       ├── _rate-limit.ts           # 滑动窗口限流（AI 45/分·会话、180/分·IP；发布 20/分·会话、60/分·IP）
    │       └── session/health/stats/me/items/items/[id]/claims/claims/[id]/admin/{reset,diagnostics}/agent/ai/{analyze-image,match,verify}
    ├── components/                      # 业务组件：campus-agent/board/search/location-fields/zone-map、demo-shell、
    │                                    # item-card/claim/detail/thumb、match-alert/results、my-campus、plaza-notices、
    │                                    # profile-panel、publish-item、published-matches、stats-admin-link、ui/primitives
    ├── lib/
    │   ├── storage-paths.ts / image-storage.ts / item-photo.ts / clipboard.ts / profile.ts
    │   ├── api-client.ts / search-transfer.ts / posted-matches.ts / campus-dashboard.ts
    │   ├── ai/                          # provider / analyze / embedding (+embedding-vector.mjs) / features /
    │   │                                # discovery / claim-verification / agent-dialogue / agent-safety / agent-tasks
    │   ├── db/                          # store / sqlite-engine / migrations / item-query / item-text /
    │   │                                # verification / claim-flow / seed / seed-embeddings / json-file
    │   └── domain/                      # idempotency / jobs / audit / telemetry
    └── types/                           # api.ts / agent.ts / claim.ts 共享契约类型
```

## 3. 数据层现状

### 3.1 双引擎切换（`src/lib/db/store.ts`、`storage-paths.ts`）

- **优先级**：① `CAMPUS_STORAGE_ENGINE=json` 强制 JSON（秒级回滚）；② `CAMPUS_STORAGE_ENGINE=sqlite`，或设置 `CAMPUS_SQLITE_FILE`，或 `CAMPUS_DATA_FILE` 以 `.sqlite/.sqlite3/.db` 结尾，且 Node 支持 `node:sqlite` → SQLite；③ 其余默认 `data/campus.json`。
- **路径**：SQLite 默认 `data/campus.sqlite`（与 JSON 导入回退文件同目录），种子缓存为同目录 `seed-embeddings.json`；`uploads/` 始终位于当前生效数据文件同目录。无写权限/文件损坏降级内存态（`storageMode="memory"`）；`CAMPUS_DATA_FILE` 在 Vercel 环境默认落到临时目录。
- **种子**：内置 18 条模拟物品（24 处莆田学院地标，`CAMPUS_PLACES`）；`syncSeedEmbeddings` 用指纹校验的 `seed-embeddings.json` 缓存恢复/复用 768 维种子向量；`resetDatabase` 重建种子数据并保留可复用向量。
- **线上状态**（是否已切 SQLite v3、18/18 向量覆盖、每日热备）：**需线上核实**，仓库内仅能验证代码与自检脚本。

### 3.2 SQLite Schema 与写入语义（`migrations.ts`、`sqlite-engine.ts`）

- **当前迁移版本 v3**（`001_enterprise_initial_schema` → `002_job_worker_lease` → `003_fencing_tokens`）。**共 10 张表 = `schema_migrations` + 9 张业务表**（AGENTS.md 所称“9 张业务表”即此口径）。

| 表名 | 作用 / 关键字段 |
| :--- | :--- |
| `schema_migrations` | 已应用迁移版本（当前 3） |
| `items` | 公开字段 + 私有字段（`owner_id`、`secret_hint`、`private_place`、`private_time`、`contact_info`、`embedding_json`、`embedding_model/dim/updated_at`、`first_matched_at`、`has_reported_time`） |
| `claims` | 认领申请、核验 `round_json`、`failures`、`score`、人工复核 `evidence`、`note`、双方确认标记、`resolved_at` |
| `point_ledger` | 荣誉积分不可变账本；`UNIQUE(claim_id, reason)` 防重复加分（交接 +10） |
| `agent_tasks` | 小智监控任务（`session_id`、`intent`、线索、向量、初始/增量匹配；总上限 50 FIFO） |
| `agent_photo_drafts` | 会话级图片向量草稿（24h 过期，最多 100 条） |
| `claim_notices` | 站内通知（匹配/认领/复核/交接/异常；上限 200 FIFO） |
| `idempotency_keys` | 跨进程幂等键（`owner_token` 围栏、30s 租约、`payload_hash` 冲突检测、24h 保留） |
| `background_jobs` | 事务型 Outbox（`embedding.backfill`，`claim_token` 围栏、30s 租约、`content_fingerprint` 防旧内容覆盖，最多 3 次） |
| `audit_logs` | 脱敏审计（`request_id`、`actor_role`、`action`、`outcome` 等，不存密钥/联系方式） |

- **并发与写回**：`PRAGMA busy_timeout=5000`、WAL、`synchronous=NORMAL`、`foreign_keys=ON`；WAL 切换与迁移在遇 `SQLITE_BUSY/LOCKED`（errcode 5/6）时 5 秒内退避重试。所有业务写事务用 `BEGIN IMMEDIATE` 串行；`updateDatabase` 加锁后重读最新快照，由 `writeSnapshotDiffLocked` **只写回差异行**并清理删除行，事务内同步提交幂等记录/Outbox。`BUSY/LOCKED` 与业务回调异常原样抛出、不降级内存；仅非锁类存储异常才降级内存（`updateDatabase` 中为非锁类存储 IO 错误）。多进程同时写入由 SQLite 锁 + `busy_timeout` 保证不丢更新。

### 3.3 上传图片、迁移与备份

- **上传落盘（`image-storage.ts`）**：仅接受 JPEG/PNG/WebP/GIF/BMP 的 Base64 Data URL（源 ≤2,800,000 字节）；`sharp` 自动旋转、白底展平、等比缩至 ≤1600px、转 WebP（quality 80、effort 4，输出 ≤2,000,000 字节），按 UTC 年月写入 `uploads/items/YYYY/MM/<uuid>.webp`（目录 0700/文件 0600，先写临时文件再原子重命名），数据库只保存 `/uploads/items/...` 短路径。读取路由校验 key 正则并防路径穿越，单文件 >2MB 返回 404，响应带 `public, max-age=31536000, immutable` 与 `nosniff`。
- **清理**：发布失败且未入库时删除刚落盘文件；`DELETE /api/items/[id]` 删除已下架帖子时，若 `imageUrl` 为 `/uploads/` 且不再被其他物品引用则删除文件；已完成交接的帖子禁止下架。
- **`npm run images:migrate`**：扫描 `data:image/` 旧图片，用 `saveImageDataUrl` 重编码落盘并更新数据库；`--dry-run` 只统计不写入；输出 JSON（`scannedItems/dataUrlImages/migrated/failed/ok`），有失败则退出码 1。
- **`npm run db:migrate`**：JSON → SQLite，支持 `--from`、`--to`、`--verify-only`；覆盖已有目标前用 `VACUUM INTO` 生成备份；逐字段深校验物品/认领/任务/通知与 768 维向量余弦（阈值 `0.999999`），并执行 `PRAGMA quick_check`。
- **`npm run db:backup`**：`backup [--target <数据文件>] [--out-dir <目录，默认 backups>]` 用 `VACUUM INTO` 做 WAL 安全热备并校验 `quick_check` + SHA-256，同时备份 `seed-embeddings.json` 与整个 `uploads/` 到 `uploads-<时间戳>/`；`restore --offline-confirmed --from <备份> [--to <目标>]` 需先停服，先对现库生成 `.pre-restore.bak` 再原子替换，清除 SQLite `-wal/-shm` 并复验。恢复图片时把对应 `uploads-<时间戳>/` 拷回数据目录 `uploads/`。

### 3.4 接口分页、限流与横切能力

- **`GET /api/items` 分页**：可选 `limit`（1–100 整数）与 `cursor`（base64url 编码的 `[createdAt, id]`）；`cursor` 必须与 `limit` 同传；游标无效返回 `400 invalid_input`。**不传 `limit` 时兼容旧行为**：返回全量 `items + total`；传 `limit` 时额外返回 `hasMore` 与 `nextCursor`。排序固定 `createdAt DESC, id DESC`，过滤支持 `type/location/campusPlaceId/category/status/q`（`q` 最长 160，支持“今天/昨天/前天”日期过滤，校区日按 `Asia/Shanghai`）。
- **限流（`_rate-limit.ts`，60s 滑动窗口）**：AI 分组 `45/分·会话、180/分·IP`（`POST /api/agent`、`POST /api/ai/analyze-image`、`POST /api/ai/match`）；`GET /api/agent` 轮询使用独立 `poll` 分组不占写/AI 配额；发布独立分组 `20/分·会话、60/分·IP`（`POST /api/items`）。超限返回 `429`、`Retry-After`、错误码 `rate_limited`。会话来自 `campus_demo` Cookie（无会话按匿名 IP 计），IP 取 `X-Forwarded-For` 最后一跳（仅 4/6 合法 IP，否则 `local`），桶上限 8192。
- **幂等与横切**：`POST /api/items`、`POST /api/claims`、`PATCH /api/claims/[id]` 支持 `Idempotency-Key`（8–128 位 `[A-Za-z0-9._:-]`）；SQLite 下 DB 持久化 + 租约围栏，JSON/内存下进程内存；命中重放带 `X-Idempotent-Replay: true`，同键异载或处理中返回 `409`；5xx 不缓存。统一 `X-Request-Id`、`Cache-Control: no-store`；审计日志脱敏（屏蔽含 secret/contact/token/key/answer 等字段并截断 actor）；`GET /api/admin/diagnostics` 需 `admin` 角色，汇总存储/表计数/任务/telemetry/最近审计。请求体上限普通 JSON 32KB，含图 JSON 3,532,768 字节（Base64 上限 3,500,000 字符并校验魔数）。客户端 `api-client.ts` 对 GET 与 502/503/504 自动重试最多 3 次。

## 4. AI 模块与参数

### 4.1 阿里云百炼向量匹配（`embedding.ts`、`discovery.ts`、`features.ts`）

- **接口**：`https://dashscope.aliyuncs.com/api/v1/services/embeddings/multimodal-embedding/multimodal-embedding`；模型 `tongyi-embedding-vision-flash`；超时 7000ms；向量须为 768 维有限且非零（`hasEmbedding`）。
- **输入**：物品文本为 `itemEmbeddingText = [title, color, ...tags, description].filter(Boolean).join(" ").slice(0,1000)`；检索查询文本直接用用户描述（最多 1000 字符）。图片支持 Base64 Data URL、`/uploads/`（经 `resolveUploadedImagePath` 安全解析，文件 ≤20MB）与 `public/` 下静态路径（`realpath` 校验），**禁止抓取任意外部 URL**。Base64 正文上限 4,000,000 字符；BMP 且 <3MB 直接透传，其余 `sharp` 自动旋转、缩至 ≤1280×1280（不放大）、白底展平、JPEG quality 78，输出需 <3MB。`itemEmbeddingFingerprint = sha256({text, imageUrl})` 用于后台补算防陈旧。
- **校准曲线（`calibratedScore`）**：
  - 跨模态（文↔图）：`round(clamp(20 + 300 × raw, 20, 98))`；
  - 同模态（文↔文 / 图↔图）：`round(clamp(15 + 210 × (raw − 0.50), 15, 98))`；模态按 `Boolean(clues.hasImage) !== Boolean(candidate.imageUrl)` 判定。
- **加权打分（`rank` / `matchCard`）**：权重固定 `向量（或标签兜底）0.55 + 类别 0.15 + 地点 0.15 + 时间 0.15`，缺失维度不计权重，总分 `min(98, round(Σ(值×权)/Σ有效权))`。
  - 类别：相同 `100`，不同 `0`，未知省略；
  - 地点：同精确地标 `100`；地标不同但大区相同 `60`；任一方无地标时仅大区相同 `90`；不同 `0`；
  - 时间：`max(0, 100 − round(gapDays × 12))`，无日期或 `hasReportedTime === false` 时省略。
- **召回与过滤**：有合法向量的候选按原始余弦降序（并列按 `createdAt` 降序）取 **Top 10**；标签通道对所有候选计算 `tagRelevance`（同子类基准 71 / 仅关键词基准 42，加 `25 × 命中词数 / 有效词数`，颜色吻合 `+12`、冲突 `−20`，上限 100，**低于 53 丢弃**；明确品类冲突直接丢弃；有效词为长度 ≥2 且非颜色/地点词）。标签命中若命中已有向量候选则并入向量通道按向量打分，否则按标签分生成卡片。向量通道过滤：明确品类冲突（`queryKind !== candidateKind`，双方子类均可识别）直接剔除（同时在打分中把向量限幅 `≤52`）；`category === 0 && vector < 60` 剔除；纯文查询且 `category !== 100 && (location ?? 0) < 60 && vector < 62` 剔除；最终显示底线 `MIN_VISIBLE_SCORE = 52`（作用于向量通道；标签候选以 `tagRelevance ≥53` 为准）。两路合并取 **Top 5** 后按综合分降序展示；最终无 embedding 方法命中时 `usedMock = true`。
- **联动阈值**：发布新帖时 `recordFoundMatches` 以对方为查询、阈值 `≥60` 才写入通知并补 `firstMatchedAt`；`/api/ai/match` 传 `itemId` 时若有 `≥55` 的结果则补 `firstMatchedAt`；小智任务初始匹配 `≥55`、增量推送 `≥60`（增量最多 50 条）。发布时若已配置 `DASHSCOPE_API_KEY` 但向量缺失，在物品创建同一事务内写 Outbox `embedding.backfill`（延迟 2s、最多 3 次、30s 租约；后台 worker 每 30s 扫描、单次最多处理 5 条且逐条领取）。百炼 Key 缺失/超时/异常时自动降级标签匹配，不返回 500。

### 4.2 智谱识图、小智对话与防冒领核验（`provider.ts`、`analyze.ts`、`agent-*.ts`、`claim-verification.ts`）

- **统一调用（`provider.ts`）**：`${AI_BASE_URL}/chat/completions`，默认 `https://open.bigmodel.cn/api/paas/v4`；有图用 `AI_VISION_MODEL`（默认 `glm-4v-flash`，超时 10s），纯文用 `AI_TEXT_MODEL`（默认 `glm-4-flash`，超时 7s）；`temperature 0.2`、`max_tokens 900`、`redirect: "error"`、`cache: "no-store"`；要求只返回 JSON 对象，自动剥离 Markdown 代码块，失败返回 `undefined` 并记录降级遥测。
- **识图填表（`analyze.ts`）**：输出 `title(≤90)/category(枚举)/color(≤30)/tags(≤8 且每项≤30)/suggestedSecretHint(≤180)`；任何字段不合规则回退本地词典（`features.ts` 的 21 类物品与 12 色识别，`usedMock: true`）。
- **小智对话（`agent-dialogue.ts` / `agent-safety.ts` / `agent-tasks.ts`）**：
  - 入口 `guardUserInput` 按顺序拦截提示词注入、隐私/绕核验套取、代码注入、辱骂、越界（写代码/作业/股票/天气等）与无意义输入；回复经 `sanitizeAgentReply` 去 HTML、拦截疑似泄露（密钥/系统提示/角色 JSON）并脱敏手机号/邮箱/微信等联系方式后截断 260 字符；历史取最近 12 条并清洗（模型仅见最近 6 条）。
  - 模型输出模式为 `chat / collect / search`，另有本地 `reset`（“重新开始/清空线索”等，且无图片、无进行中任务时触发）；识别 `lost/found` 双向意图、纠错（`replaceFeatures`）与公开广场问答（仅注入公开计数与地标/类别，不注入私密字段）；单次回复 prompt 要求 ≤130 字。
  - 线索齐备或用户明确开始时创建/更新该会话的 `agent_tasks`（任务 ID 32 位 hex，需 `campus_demo` 会话）；新发帖通过 `notifyAgentTasks` 写增量；`agent_photo_drafts` 24h 过期、最多 100 条；任务总数 50 FIFO；前端轮询 `GET /api/agent?task=`。
- **防冒领核验（`claim-verification.ts`、`verification.ts`、`claim-flow.ts`）**：
  - `secretHint` 以 `；/;/换行` 分组、组内用 `|` 分隔同义答案，最多 3 组；过滤不确定/泛化词/纯颜色/已在公开字段出现的答案；`privateVerification` 汇总特征 + 非公开的 `privatePlace/privateTime`；有效线索 **≥2 条** 才置 `canVerify=true`。
  - `makeClaimQuestions` 最多生成 3 题（取有效线索前 3 条；不足时补齐缺失的地点/时间槽位；仅地点+时间线索时为 2 题）：典型 3 题为 2 道 4 选 1 地点/时间选择题 + 1 道物品定制开放细节题——地点/时间线索排前并做 4 选 1（AI 生成 3 个干扰项 + 本地场景池兜底，选项用 `crypto.randomInt` 洗牌，最多 2 道）；物品特征保留为开放题；纯特征线索时第 1 题强制开放不泄题；若照片明显可见答案，该题答案清空不计分。题干与选项校验防泄题（长度 ≥6 且不包含参考答案）。
  - `gradeClaim`：先本地判分（口语归一化、数字/颜色冲突防护、特征线索二分图最大不重复匹配，支持换序但同一线索只计一次）；可判题 ≥2 且本地未全对时才调智谱语义评分，且模型判定必须同时通过本地 token 重叠校验才算命中；无 Key/失败退回本地分。**答对 ≥2 题自动通过**（`method="automatic"`，解锁联系方式、物品置 `claimed`、同物品其他待处理认领置 `rejected`）。
  - **未通过路径**：有效可判题 <2 时直接转人工复核；否则失败次数 +1（`MAX_CLAIM_FAILURES = 3`），满 3 次转人工复核并通知管理员。`canVerify=false` 可直接申请人工复核；`canVerify=true` 需先失败至少 1 次才可申请。人工复核由拾主在 `/me` 审核 `approve / reject`，通过后同样解锁联系方式；交接需失主 `received` + 拾主 `handed` 双确认后置 `resolved`，并由不可变 `point_ledger` 记拾主 +10 分。联系方式仅在 `approved/resolved` 后由 `GET/POST /api/claims` 返回。旧 `/api/ai/verify` 恒返回 `409 claim_flow_required`。

## 5. 部署、运维与接手

### 5.1 线上架构与安全边界

- 线上为阿里云 ECS + 单 Node 进程监听回环端口 + Web 反代（systemd 或 PM2、域名/证书/端口/数据目录均**需线上核实**）；生产建议 Node 24.x。持久化数据目录与代码解耦，`uploads/`、`seed-embeddings.json` 与数据库同目录，热备输出目录默认 `backups/`（线上实际路径需核实）。
- 密钥仅放 `.env.local`（或服务器私有环境文件，需核实实际路径），权限 600，不入库、不打印；无任何 Key 也可启动并完整走离线降级演示。安全响应头在 `next.config.ts`（`nosniff`、`X-Frame-Options: DENY`、Referrer-Policy、Permissions-Policy）；`.app-header` 禁止 `backdrop-filter/transform/filter`（避免移动端固定底部导航错位）。

### 5.2 常用命令（均以 `package.json` 实际脚本为准）

```bash
npm ci && npm run dev                         # 本地开发
npm run build && npm run start                # 生产构建/启动（Next 默认 3000，PORT 可改）
npm run typecheck && npm run lint && npm run build
npm run test:api                              # 核心业务 + 无 Key 降级（需先 build；合成临时数据）
npm run test:enterprise                       # SQLite/幂等/租约/并发/热备/上传落盘（需先 build）
npm run eval:ai                               # 12 组样本离线评估；-- --json 输出 JSON，-- --live 调真实百炼
npm run check:deploy                          # 需 .env.local 与两个 API Key；检查数据目录/SQLite/模拟向量覆盖
npm run verify:live -- <站点根URL>             # 9 项只读验收；全库向量覆盖须 100%
npm run db:migrate -- [--from <json>] [--to <sqlite>] [--verify-only]
npm run db:backup -- backup [--target <数据>] [--out-dir <目录>]
npm run db:backup -- restore --offline-confirmed --from <备份> [--to <目标>]
npm run embedding:backfill                    # 补算缺失的模拟物品向量（缺失且无 DASHSCOPE_API_KEY 报错）
npm run images:migrate -- [--dry-run]         # Base64 旧图迁移为 uploads 文件
npm run package:source                        # 生成不含密钥/运行数据的源码 ZIP（基于 HEAD）
```

- 上线/更新顺序：停服或切换 release → `git pull --ff-only` → `npm ci --include=dev --include=optional` → `npm run build` → `npm run embedding:backfill`（如需）→ `npm run check:deploy` → 启动服务 → `npm run verify:live -- <URL>`。对已有服务器执行 `db:backup`（会一并备份 `uploads/`）；恢复前必须停服并确认 `--offline-confirmed`。`images:migrate` 建议在停服或低峰执行。`check:deploy` 统计模拟记录覆盖率，`verify:live` 要求健康接口返回的全库向量覆盖 100%，分母不同。

### 5.3 环境变量清单（仅变量名；值由各环境私密配置）

| 变量名 | 必填 | 说明 |
| :--- | :--- | :--- |
| `ZHIPU_API_KEY` | 可选（缺失降级） | 智谱 Key（识图、小智、核验出题/评分、AI 帮填） |
| `DASHSCOPE_API_KEY` | 可选（缺失降级标签匹配） | 百炼 Key（768 维向量；`embedding:backfill` 有缺口时必需） |
| `AI_BASE_URL` | 可选 | 默认 `https://open.bigmodel.cn/api/paas/v4`（可带或不带 `/chat/completions`） |
| `AI_VISION_MODEL` | 可选 | 默认 `glm-4v-flash` |
| `AI_TEXT_MODEL` | 可选 | 默认 `glm-4-flash` |
| `CAMPUS_RESET_TOKEN` | 可选 | 非空才启用管理员凭据（演示重置、管理员代下架/标记已找回）；请求头 `x-campus-reset-token`，恒定时间比对 |
| `CAMPUS_STORAGE_ENGINE` | 可选 | `json` 强制回滚 JSON；`sqlite` 启用 SQLite；优先级最高 |
| `CAMPUS_SQLITE_FILE` | 可选 | SQLite 路径（设置后默认自动启用 SQLite，除非 engine=json）；默认 `data/campus.sqlite` |
| `CAMPUS_DATA_FILE` | 可选 | JSON 路径（默认 `data/campus.json`）；以 `.sqlite/.sqlite3/.db` 结尾时也启用 SQLite |
| `PORT` | 可选 | Next.js 监听端口（默认 3000）；`VERCEL` 为平台注入变量，仅用于切换默认数据目录 |

### 5.4 下一会话快速定位与排查顺序

| 场景 / 关键词 | 首看文件 |
| :--- | :--- |
| 匹配打分、召回、阈值、标签兜底 | `src/lib/ai/discovery.ts`、`embedding.ts`、`features.ts` |
| 向量化输入/图片预处理/超时 | `src/lib/ai/embedding.ts`、`src/lib/image-storage.ts` |
| 防冒领出题、评分、解锁/失败 | `src/lib/ai/claim-verification.ts`、`src/lib/db/verification.ts`、`claim-flow.ts` |
| 小智对话/安全护栏/任务推送 | `src/lib/ai/agent-dialogue.ts`、`agent-safety.ts`、`agent-tasks.ts`、`src/app/api/agent/route.ts` |
| 双引擎、写入、行级 diff、缓存 | `src/lib/db/store.ts`、`sqlite-engine.ts`、`migrations.ts`、`storage-paths.ts` |
| 分页、限流、幂等、审计、诊断 | `src/lib/db/item-query.ts`、`src/app/api/_rate-limit.ts`、`_validation.ts`、`src/lib/domain/*` |
| 上传/读取/下架清理/备份恢复 | `src/lib/image-storage.ts`、`src/app/uploads/[...path]/route.ts`、`scripts/db-backup.mjs`、`migrate-images-to-files.ts` |
| 契约与交接底线 | `docs/api-contract.md`（若未同步以源码为准）、`docs/handoff-rules.md`、`AGENTS.md` |

- **接手原则**：先读 `AGENTS.md` + 两份 handoff + 最近 `git log`；不要读取本机 `.env.local` 或 `data/` 运行数据做审查，用隔离副本/合成配置（`test:api`、`test:enterprise` 已如此）。改动后跑全部门禁（见 `handoff-rules.md` 铁律 7）。
- **线上问题排查顺序**：① `GET /api/health` 看 `storageMode`、`embeddedCount/itemsCount`、Key 配置布尔值；② `GET /api/admin/diagnostics`（管理员会话）看 `storage.journalMode/schemaVersion`、表计数、任务队列、telemetry 与最近审计；③ 在服务器执行 `npm run check:deploy` 与 `npm run verify:live -- http://127.0.0.1:<端口>`；④ 检查数据目录权限/磁盘、服务日志中 API/AI 降级日志与 `X-Request-Id`；⑤ 若 `storageMode=memory` 或向量缺失，先停写、备份并按 5.2 恢复/回填，勿在内存态继续演示写入。
