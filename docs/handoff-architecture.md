# 智寻校园 · 当前架构交接文档（Handoff Architecture）

> 本文档面向接手架构演进（前后端分离 / Spring Boot 重构）的协作者，所有内容严格对齐当前仓库实际代码与阿里云线上运行状态（截至 2026-12-22）。

---

## 1. 技术栈与运行时

| 层级 | 当前选型 | 版本 / 说明 |
| :--- | :--- | :--- |
| **前端 + 全栈框架** | Next.js (App Router + Turbopack) + React + TypeScript | `next ^16.5.3` / `react ^19.2.0` / `typescript ^5.9.0` |
| **样式方案** | Tailwind CSS v4 + 自定义 CSS Token（`src/app/globals.css`） | `tailwindcss ^4.3.5`（移动端优先，适配 320px–1440px） |
| **图像处理** | `sharp` | `0.35.6`（服务端统一转码压缩至 ≤ 1280px JPEG，≤ 3 MB） |
| **数据持久化** | 双引擎：**Node.js 24 原生 SQLite 3（WAL 模式，v3）** / **JSON 文件兼容模式** | `node:sqlite`（Node `>= 20.9`，生产运行 `v24.14.1`） |
| **视觉与对话 AI** | 智谱开放平台（OpenAI 兼容接口） | 识图 `glm-4v-flash`（超时 10s）、对话/出题/辅助评分 `glm-4-flash`（超时 7s） |
| **跨模态向量 AI** | 阿里云百炼 DashScope Multimodal Embedding | `tongyi-embedding-vision-flash`（768 维，超时 7s） |
| **部署环境** | 阿里云 ECS Linux + systemd (`zhixun-campus`) + 宝塔反向代理 | Node 监听回环地址，公网经反代转发 |

---

## 2. 目录结构

```text
.
├── docs/                                # 需求、架构、部署与交接文档
│   ├── handoff-architecture.md          # 本文件：架构、数据层、AI 与部署交接
│   ├── api-contract.md                  # 全部 14 个 API 完整契约（Spring Boot 复刻依据）
│   ├── handoff-rules.md                 # 竞赛与重构铁律、验收底线
│   ├── 企业级架构设计与改造方案.md        # ER 图、状态机、时序图与灾备说明
│   └── 阿里云部署与更新指南.md            # 服务器首次部署与日常更新手册
├── public/images/demo/                  # 6 张内置演示物品实拍 WebP 静态图
├── scripts/                             # 门禁、迁移、热备、AI 评估与打包脚本
│   ├── smoke-api.mjs                    # npm run test:api 核心业务与无 Key 降级自测
│   ├── test-enterprise.mjs              # npm run test:enterprise SQLite/幂等/租约/热备自测
│   ├── eval-ai-matching.ts              # npm run eval:ai 12 组样本检索评估
│   ├── migrate-json-to-sqlite.ts        # npm run db:migrate JSON → SQLite 迁移与深校验
│   ├── db-backup.mjs                    # npm run db:backup WAL 在线热备与离线恢复
│   ├── backfill-embeddings.ts           # npm run embedding:backfill 768 维向量回填
│   ├── deploy-check.mjs                 # npm run check:deploy 上线前自检
│   ├── verify-live.mjs                  # npm run verify:live 公网 9 项只读验收
│   └── package-source.mjs               # npm run package:source 生成干净源码 ZIP
└── src/
    ├── app/                             # Next.js App Router 页面与 API
    │   ├── page.tsx                     # / 广场首页
    │   ├── agent/page.tsx               # /agent 小智对话助手
    │   ├── publish/page.tsx             # /publish 发布寻物 / 招领
    │   ├── items/[id]/page.tsx          # /items/[id] 物品详情与认领核验
    │   ├── items/[id]/matches/page.tsx  # /items/[id]/matches 发布后立即匹配页
    │   ├── stats/page.tsx               # /stats 校园数据看板
    │   ├── me/page.tsx                  # /me 我的（按身份展示认领/复核/发布/通知/管理台）
    │   └── api/                         # 14 个 Route Handler + 公共中间件
    │       ├── _http.ts                 # 统一 JSON 响应、X-Request-Id、错误处理与 HTTP 指标
    │       ├── _session.ts              # campus_demo Cookie、x-demo-role、管理员令牌校验
    │       ├── _rate-limit.ts           # 滑动窗口限流（AI：45/分·会话、180/分·IP；发布：20/分·会话、60/分·IP）
    │       ├── _validation.ts           # 请求体上限、字段校验、图片魔数校验
    │       └── ...                      # 见 docs/api-contract.md
    ├── uploads/[...path]/               # 上传图片读取路由（uploads 目录、安全路径校验与长期缓存）
    ├── components/                      # 前端业务组件 + components/ui/primitives.tsx
    ├── lib/
    │   ├── storage-paths.ts             # 持久化目录与 uploads 目录解析（与 JSON/SQLite 文件同目录）
    │   ├── image-storage.ts             # 图片校验/重编码 WebP 落盘、读取与删除（路径穿越防护）
    │   ├── ai/                          # provider / analyze / embedding / discovery / agent-* / claim-verification
    │   ├── db/                          # store / sqlite-engine / migrations / json-file / claim-flow / seed*
    │   └── domain/                      # idempotency / jobs / audit / telemetry
    └── types/                           # api.ts / agent.ts / claim.ts 前后端共享契约类型
```

---

## 3. 数据层现状（JSON / SQLite 迁移进度）

### 3.1 双引擎切换机制（`src/lib/db/store.ts`）

- **当前线上状态**：阿里云 ECS 已完成 SQLite 3 WAL（Schema v3）切换并稳定运行，18 条内置模拟物品向量覆盖率 `18/18 (100%)`，并保留迁移前 JSON 备份与每日热备能力。
- **引擎选择优先级**：
  1. 若 `CAMPUS_STORAGE_ENGINE=json`，强制使用 JSON 文件引擎（支持秒级回滚）。
  2. 若 `CAMPUS_STORAGE_ENGINE=sqlite`，或设置了 `CAMPUS_SQLITE_FILE`，或 `CAMPUS_DATA_FILE` 以 `.sqlite/.sqlite3/.db` 结尾，且当前 Node 支持 `node:sqlite`，则启用 SQLite 3 WAL 引擎。
  3. 其余默认兼容 `data/campus.json`；当无持久化写权限或文件损坏时自动降级到内存态（`storageMode="memory"`）。

### 3.2 SQLite Schema（v3，9 张规范化表，`src/lib/db/migrations.ts`）

| 表名 | 作用 |
| :--- | :--- |
| `schema_migrations` | 版本号与迁移记录（当前 v3） |
| `items` | 物品公开字段 + 服务端私有字段（`owner_id`、`secret_hint`、`contact_info`、`private_place`、`private_time`、`embedding_json`、`first_matched_at`） |
| `claims` | 认领申请、核验轮次 `round_json`、失败次数、人工复核证据、交接留言、双方确认标记与结案时间 |
| `point_ledger` | 拾主荣誉积分不可变账本（按 `claim_id` 唯一约束防止重复加分） |
| `agent_tasks` | 小智持续监控任务（绑定 `session_id`，含初始匹配与增量推送记录，上限 50 条 FIFO） |
| `agent_photo_drafts` | 小智会话级图片向量草稿缓存 |
| `claim_notices` | 站内通知（匹配通知、认领/复核/交接/异常通知，上限 200 条 FIFO） |
| `idempotency_keys` | 跨进程 DB 级幂等键表（含 `owner_token` 租约栅栏、30s 租约、`request_hash` 冲突检测） |
| `background_jobs` | 事务型 Outbox 异步补偿队列（向量补算任务，含 `claim_token` + 30s 租约 + `content_fingerprint` 版本防覆盖） |
| `audit_logs` | 脱敏操作审计日志（记录 `request_id`、`actor_role`、`action`、`resource_type/id`、`outcome`，不含密钥与私密联系方式） |

> **Spring Boot 迁移建议**：上述表结构可直接平移至 MySQL / PostgreSQL / SQLite。特别注意将 `items` 的私有字段（`contact_info`、`secret_hint`、`private_place`、`private_time`、`embedding_json`）与对外 DTO 严格隔离，避免在任何列表/详情接口泄露。

### 3.3 迁移与热备工具

- `npm run db:migrate`：从 JSON 迁移到 SQLite 并校验全量业务字段与 768 维向量余弦一致性（支持 `--verify-only`）。
- `npm run db:backup -- backup`：SQLite 模式使用 `VACUUM INTO` 合并未 checkpoint 的 WAL 帧并校验 `PRAGMA quick_check` 与 SHA-256；JSON 模式做完整副本校验；若数据目录存在 `uploads/` 会同步复制到 `backups/uploads-<时间戳>/`。
- `npm run db:backup -- restore --offline-confirmed --from <bak> --to <target>`：需先停服确认后执行原子替换并自动生成 `.pre-restore.bak`；需要恢复图片时先将对应 `backups/uploads-<时间戳>/` 目录拷回数据目录的 `uploads/`。
- `npm run images:migrate`：把历史数据中仍以 `data:image/...;base64,` 保存的 `items.imageUrl` 重编码为 WebP 并落盘到 `uploads/items/YYYY/MM/`，更新数据库记录；支持 `--dry-run` 只统计不写入。

---

## 4. AI 模块架构与精确参数

### 4.1 阿里云百炼跨模态向量匹配（`src/lib/ai/embedding.ts`、`src/lib/ai/discovery.ts`）

- **接口与模型**：
  - Endpoint：`https://dashscope.aliyuncs.com/api/v1/services/embeddings/multimodal-embedding/multimodal-embedding`
  - Model：`tongyi-embedding-vision-flash`
  - 输出维度：**768 维**浮点向量（超时 `7000ms`）
- **输入预处理**：
  - 文本输入：`[title, color, ...tags, description]` 拼接后截断至 `1000` 字符。
  - 图片输入：仅允许 Base64 Data URL 或 `public/` 下静态路径（禁止 SSRF 抓取外部 URL）；经 `sharp` 自动旋转、缩放至 `≤ 1280×1280`、白底展平并转码 JPEG（`quality: 78`），确保 `< 3 MB`（BMP 直传且 `< 3 MB`）。
  - 物品同时有图和文时，优先用图片生成跨模态向量；无图时用文本生成向量。
- **余弦相似度校准曲线（`calibratedScore`）**：
  - **跨模态（文搜图 / 图搜文）**：`round(clamp(20 + 300 * raw, 20, 98))`（原余弦无关约 `0.02–0.06`，强相关约 `0.16–0.28`）。
  - **同模态（文搜文 / 图搜图）**：`round(clamp(15 + 210 * (raw - 0.50), 15, 98))`（原余弦无关约 `0.50–0.65`，真匹配约 `0.78–0.96`）。
- **多路召回与多维加权打分（`rank`）**：
  - 召回：**向量余弦 Top 10 ∪ 标签相关性命中（`tagScore >= 53`）**，合并去重后取 **Top 5**，最终按综合分降序展示。
  - 权重分配：**向量（或标签兜底）`0.55` + 类别 `0.15` + 地点 `0.15` + 时间 `0.15`**（缺失维度不计入分母，总分封顶 `98`）。
    - 类别分：相同 `100`，不同 `0`，未知省略。
    - 地点分：同精确地标 `campusPlaceId` 为 `100`；地标不同但同大区 `location` 为 `60`；仅大区相同（任一方无地标）为 `90`；不同为 `0`。
    - 时间分：`max(0, 100 - round(gapDays * 12))`。
  - **品类冲突限幅与噪声过滤**：
    - 识别出明确物品子类冲突（`queryKind !== candidateKind`，如雨伞 vs 笔记本）时，向量分限幅 `<= 52` 且在向量通道直接过滤。
    - 展示底线：`MIN_VISIBLE_SCORE = 52`。
    - 品类不符且向量低（`category === 0 && vector < 60`）→ 过滤。
    - 纯文搜索且品类、地点均未命中且语义不足（`!hasImage && category !== 100 && (location ?? 0) < 60 && vector < 62`）→ 过滤。
  - **自动降级**：`DASHSCOPE_API_KEY` 未配置、超时或接口异常时，自动退回 `tagRelevance` 标签/关键词匹配（同子类基准 `71`，关键词基准 `42`，颜色吻合 `+12` / 冲突 `-20`，最低 `53`）；发帖时若因百炼瞬时失败缺失向量，写入 Outbox 后台异步补算。

### 4.2 智谱识图、小智对话与核验辅助（`src/lib/ai/provider.ts`、`analyze.ts`、`agent-dialogue.ts`、`claim-verification.ts`）

- **统一调用入口（`provider.ts`）**：调用 `${AI_BASE_URL}/chat/completions`（默认 `https://open.bigmodel.cn/api/paas/v4`），`temperature: 0.2`，`max_tokens: 900`，强制要求返回 JSON 对象，自动剥离 Markdown 代码块并容错降级。
- **识图填表（`analyze.ts`）**：`glm-4v-flash`（有图，10s 超时）/ `glm-4-flash`（纯文，7s 超时），输出 `title / category / color / tags(<=8) / suggestedSecretHint`；失败降级本地词典提取（`usedMock: true`）。
- **小智多轮对话（`agent-dialogue.ts` + `agent-safety.ts`）**：
  - 入口先过 `guardUserInput` 安全护栏（拦截提示词注入、索要系统密钥/环境变量/联系方式、无关编码/炒股话题），并清洗历史消息。
  - 支持 `chat / collect / search / reset` 四种对话模式，识别寻物/招领双向意图、线索纠错（`replaceFeatures`）、公开广场统计问答（仅注入公开计数/地标/类别，不注入私密字段）。
  - 线索齐备或用户明确发起后创建/更新 `agent_tasks`（绑定当前会话），后续新发帖会通过 `notifyAgentTasks` 实时写入任务 `updates` 供前端 5 秒轮询推送。
- **防冒领核验（`claim-verification.ts`）**：
  - 根据拾主登记的未公开线索（`secretHint` / `privatePlace` / `privateTime`，过滤已暴露在公开标题/描述中的词）生成 3 道核验题（最多 2 道场景单选 + 至少 1 道隐蔽细节开放题），参考答案仅留服务端。
  - 评分时结合本地规范化比对、二分图最大不重复线索匹配（防同义重复刷分、支持换序作答）与模型语义比对，无 Key 时退回本地比对；人工复核通道由拾主在 `/me` 审核裁决（关于 Spring Boot 重构后的裁决权铁律详见 `docs/handoff-rules.md`）。

---

## 5. 阿里云部署方式与环境变量清单

### 5.1 线上架构

- **服务器**：阿里云 ECS Linux（2 vCPU / 2 GiB），Node.js 24.x。
- **进程管理**：`systemd` 服务 `zhixun-campus`，监听回环端口，由宝塔 Web 反向代理对外提供服务（转发 `X-Forwarded-Proto` 与 `X-Forwarded-For`）。
- **持久化目录**：数据库与种子向量缓存独立存放在服务数据目录（如 `/var/lib/zhixun-campus/`），热备存放在 `/var/backups/zhixun-campus/`，与代码发布目录解耦。

### 5.2 启动与运维命令

```bash
# 本地开发
npm ci
npm run dev

# 生产构建与启动
npm run build
npm run start

# 质量门禁
npm run typecheck
npm run lint
npm run build
npm run test:api
npm run test:enterprise
npm run eval:ai
npm run check:deploy

# 公网只读验收（9 项）
npm run verify:live -- http://<host>
```

### 5.3 环境变量清单（仅变量名，值由各环境私密配置，禁止入库）

| 变量名 | 必填 | 说明 |
| :--- | :--- | :--- |
| `ZHIPU_API_KEY` | 可选（无则降级） | 智谱开放平台 API Key（识图、小智对话、核验出题/辅助） |
| `DASHSCOPE_API_KEY` | 可选（无则降级） | 阿里云百炼 API Key（768 维跨模态 embedding） |
| `AI_BASE_URL` | 可选 | 智谱接口基址（默认 `https://open.bigmodel.cn/api/paas/v4`） |
| `AI_VISION_MODEL` | 可选 | 视觉模型名（默认 `glm-4v-flash`） |
| `AI_TEXT_MODEL` | 可选 | 文本模型名（默认 `glm-4-flash`） |
| `CAMPUS_RESET_TOKEN` | 可选 | 启用演示重置与管理员强制编辑/下架的校验令牌 |
| `CAMPUS_STORAGE_ENGINE` | 可选 | 存储引擎选择：`sqlite` 或 `json` |
| `CAMPUS_SQLITE_FILE` | 可选 | SQLite 数据库文件路径（默认 `data/campus.sqlite`） |
| `CAMPUS_DATA_FILE` | 可选 | JSON 数据文件路径（默认 `data/campus.json`） |
| `PORT` | 可选 | Next.js 监听端口（本地默认 `3000`） |
