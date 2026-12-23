# 智寻校园 · API 契约文档（Spring Boot 复刻依据）

> **文档状态**：最后核对 **2026-12-24**，代码 HEAD **`77995e4`**。
> **核对方式**：逐文件对照 `src/app/api/**/route.ts`、内部辅助模块 `_http.ts / _items.ts / _rate-limit.ts / _session.ts / _validation.ts`、`src/app/uploads/[...path]/route.ts`、`src/types/api.ts`、`src/types/claim.ts`、`src/types/agent.ts`、`src/lib/api-client.ts`、`src/lib/image-storage.ts`、`src/lib/db/item-query.ts`、`src/lib/domain/idempotency.ts` 及近期提交 `a08fc56`、`77995e4`，未读取 `.env.local` 或 `data/` 运行数据。
> **范围口径**：`src/app/api/**/route.ts` 共 **14 个路由文件 / 19 个 HTTP 端点**（5 个 `_*.ts` 内部模块不计入路由）；另有 `src/app/uploads/[...path]/route.ts` **1 个路由文件 / 1 个 GET 端点**。合计 **15 个路由文件 / 20 个端点**。前后端分离重构时保持路径与 JSON 契约不变，或同步调整 `src/lib/api-client.ts`。

---

## 1. 通用约定

### 1.1 请求头、Cookie 与鉴权

| Header / Cookie | 适用范围 | 规则 |
| :--- | :--- | :--- |
| `Cookie: campus_demo=<64位小写hex>` | 需要演示身份的接口 | 由 `POST /api/session` 在无合法 Cookie 时下发：`HttpOnly; SameSite=Lax; Path=/; Max-Age=7776000`（90 天）；请求为 HTTPS 或带 `x-forwarded-proto: https` 时附加 `Secure`。服务端仅接受 `/^[0-9a-f]{64}$/`。 |
| `x-demo-role` | 需要演示身份的接口 | 可选，默认 `loser`；枚举 `loser` / `finder` / `admin`。缺失按 `loser`；值非法或与接口要求的角色不符返回 `403 role_required`。操作者 ID 为 `<session>:<role>`。 |
| `x-campus-reset-token` | 管理员特权校验 | 与 `CAMPUS_RESET_TOKEN`（服务端环境变量）各自 SHA-256 后 `timingSafeEqual` 比对。仅 `POST /api/admin/reset` 强制要求；`PATCH/DELETE /api/items/[id]` 用它为 `admin` 授予跨会话操作权。环境变量未配置或请求头缺失/不匹配均视为无凭据。 |
| `Idempotency-Key` | `POST /api/items`、`POST /api/claims`、`PATCH /api/claims/[id]` | 可选；格式 `/^[A-Za-z0-9._:-]{8,128}$/`，非法返回 `400 invalid_idempotency_key`。同一作用域同键同载荷返回原状态码与响应体，并带响应头 `X-Idempotent-Replay: true`；同键不同载荷 `409 idempotency_conflict`；并发同键 `409 idempotency_in_progress`；租约失效 `409 idempotency_lease_expired`。记录 TTL 24 小时，仅缓存 `< 500` 的结果；SQLite 模式持久化到 `idempotency_keys`（租约 30 秒、并发等待 8 秒），JSON/内存模式在单进程内保存。 |
| `X-Request-Id` | 全部 `/api/**` 接口 | 可传 6–64 位 `[A-Za-z0-9._-]`，否则服务端生成 UUID，并在响应头回传 `X-Request-Id`。`/uploads/...` 路由不套用此包装。 |

各接口幂等作用域：`POST /api/items` 为 `items:create:<session>`（摘要覆盖会话、公开字段、图片/私密字段 SHA-256 与 `occurredAt` 原始文本）；`POST /api/claims` 为 `claims:post:<actorId>`（载荷为校验后的 `ClaimInput`）；`PATCH /api/claims/[id]` 为 `claims:patch:<actorId>:<claimId>`（载荷 `{ claimId, action }`）。

### 1.2 响应头、缓存与错误格式

- `/api/**` 响应统一由 `respond` 包装：JSON 响应带 `Cache-Control: no-store` 与 `X-Request-Id`。
- 未捕获异常返回 `503`：`{ "error": { "code": "temporarily_unavailable", "message": "服务暂时不可用，请稍后重试。", "requestId": "..." } }`。
- 业务错误统一为：

```json
{ "error": { "code": "invalid_input", "message": "面向用户的中文提示", "requestId": "uuid-or-client-request-id" } }
```

- `GET /uploads/[...path]` 不返回 JSON：成功带 `Content-Type`、`Content-Length`、`Cache-Control: public, max-age=31536000, immutable`、`X-Content-Type-Options: nosniff`；无效、越权、缺失或超限统一 `404` 纯文本 `Not Found`，无 `X-Request-Id`。

### 1.3 限流

进程内内存滑动窗口，窗口 60 秒，最多 8,192 个桶，重启清空。超限返回 `429`、`Retry-After`（整数秒）与错误码 `rate_limited`。

| 分组 | 覆盖接口 | 每会话上限/分钟 | 同 IP 上限/分钟 |
| :--- | :--- | :--- | :--- |
| `ai` | `POST /api/ai/analyze-image`、`POST /api/ai/match`、`POST /api/agent` | 45 | 180 |
| `publish` | `POST /api/items` | 20 | 60 |
| `poll` | `GET /api/agent`（独立分组，不占用 AI 额度） | 45 | 180 |

- 无合法会话 Cookie 时，匿名请求共享 `ai:anonymous:<ip>` 桶（45 次/分），并与 IP 桶同时计数。
- IP 取 `X-Forwarded-For` 最右侧有效地址（单层可信反代追加），IPv6 归一化；无效或缺失归入共享 `local` 桶。
- `POST /api/items` 先校验会话再限流；AI/小智接口先限流再校验会话（匿名请求可能在 401 前先收到 429）。

### 1.4 请求体上限与图片处理

- 普通 JSON 请求体上限 **32,768 字节**；含图片 Base64 的接口（`POST /api/items`、`POST /api/ai/analyze-image`、`POST /api/ai/match`、`POST /api/agent`）上限 **3,532,768 字节**（即 Base64 正文上限 `3,500,000` 字符 + 32,768 字节 JSON 余量）。超过返回 `413 payload_too_large`；非法 UTF-8/JSON 或非对象返回 `400 invalid_input`。
- Base64 图片：接受纯 Base64 或 `data:image/...;base64,...`；正文长度 `≤ 3,500,000`，须为合法 Base64；按魔数校验 JPEG / PNG / WebP / GIF（BMP 仅在 `POST /api/items` 的 `imageUrl` 与 `POST /api/ai/match` 的 `imageBase64` 允许）；声明 MIME 须与实际魔数一致。超长 `413`，格式/内容错误 `400 invalid_input`。
- `POST /api/items` 的 Data URL 图片经 `sharp` 重编码：源字节 `≤ 2,800,000`、输入像素 `≤ 25,000,000`；自动旋转、白底 flatten、等比缩小到 `1600×1600` 以内（不放大）、WebP 质量 80；输出超 `2,000,000` 字节返回 `413`，解析失败 `400`。文件按 UTC 时间落盘到活动数据文件同级的 `uploads/items/YYYY/MM/<uuid>.webp`，数据库仅保存 `/uploads/items/...` 短路径；发帖失败清理新建文件，删除帖子时清理不再被引用的文件。
- `GET /uploads/[...path]`：仅允许 `items/YYYY/MM/<uuid>.(webp|jpg|jpeg|png)` 形式的键（迁移前遗留文件可为 jpg/png），校验解析后路径仍在 `uploads/` 目录内以防穿越；必须为普通文件且大小 `≤ 2,000,000` 字节。按扩展名返回 `image/webp`、`image/png`、`image/jpeg`。该路由无鉴权。

### 1.5 共享类型与枚举

- `PostType`: `"lost" | "found"`；`ItemStatus`: `"open" | "verifying" | "claimed" | "resolved"`；`DemoRole`: `"loser" | "finder" | "admin"`。
- `ItemCategory`: `"电子数码" | "证件卡包" | "生活用品" | "书籍文具" | "衣物饰品" | "其他"`；`CampusLocation`: `"图书馆" | "教学楼" | "食堂" | "操场" | "宿舍区" | "其他"`。
- `CampusPlaceId`：`src/types/api.ts` 中 `CAMPUS_PLACES` 的 24 个 ID（含 `library`、`central-field`、`weizhuang-dorm`、`weizhuang-dining`、`hongwen`、`linlu-dorm`、`east-dining` 等），每项带 `location` 类别，发布时须与 `location` 一致。
- `PublicItem`（公开接口唯一物品形态；禁止返回 `contactInfo`、`secretHint`、`privatePlace`、`privateTime`、`embedding`、`ownerId`、`firstMatchedAt` 等）：

```json
{
  "id": "string",
  "type": "lost | found",
  "title": "string",
  "description": "string",
  "category": "ItemCategory",
  "location": "CampusLocation",
  "campusPlaceId": "CampusPlaceId (optional)",
  "locationDetail": "string (optional)",
  "occurredAt": "ISO-8601",
  "color": "string",
  "tags": ["string"],
  "imageUrl": "string (optional)",
  "status": "ItemStatus",
  "isDemo": false,
  "canVerify": false,
  "createdAt": "ISO-8601",
  "updatedAt": "ISO-8601"
}
```

- 列表/匹配/小智任务内嵌的物品均为 `PublicItem`；其余响应类型在对应端点说明。

---

## 2. 接口明细（14 个 API 路由文件 / 19 个端点 + 1 个上传端点）

### 2.1 会话与健康检查

#### 1) `POST /api/session` — 初始化演示会话
- 无鉴权、无请求体。
- `200` `{ "ready": true }`；仅当当前无合法 `campus_demo` Cookie 时 `Set-Cookie` 下发新 64 位十六进制会话 ID。

#### 2) `GET /api/health` — 健康自检（公开只读）
- 无鉴权。
- `200` `HealthStatus`：

```json
{
  "ok": true,
  "itemsCount": 18,
  "embeddedCount": 18,
  "openCount": 15,
  "resolvedCount": 3,
  "zhipuConfigured": true,
  "dashscopeConfigured": true,
  "resetEnabled": false,
  "storageMode": "file"
}
```

- `storageMode`: `"file" | "memory"`（SQLite 与 JSON 持久化均为 `file`）；`resetEnabled` 取决于 `CAMPUS_RESET_TOKEN` 非空；`openCount`/`resolvedCount` 只统计对应 `ItemStatus`。

### 2.2 物品广场与帖子管理

#### 3) `GET /api/items` — 广场列表、筛选与可选分页
- 无鉴权。
- Query（全部可选）：`type`、`location`、`category`、`status`（各自枚举）、`campusPlaceId`（地标 ID，非法值 `400`）、`q`（≤160 字）、`limit`（`1–100` 正整数）、`cursor`（≤512 字，必须同时传 `limit`）。
- 行为：默认按 `createdAt` 倒序（同时间按 `id` 倒序）；`q` 对标题、描述、地点、格式化地点（地标+补充位置）、类别、颜色、标签做包含匹配（多词 AND），并识别 `今天`/`昨天`/`前天` 过滤 `occurredAt` 所在校园日。
- 分页：**不传 `limit` 保持全量兼容**，响应 `{ "items": PublicItem[], "total": number }`；传 `limit` 时响应 `{ "items", "total", "hasMore": boolean, "nextCursor": string | null }`，`total` 为过滤后的总数，`nextCursor` 为 base64url 编码游标（仅 `hasMore` 时非空）。
- 错误：`400 invalid_input`（枚举/地标/`limit`/`cursor` 非法，或仅传 `cursor` 未传 `limit`）。

#### 4) `POST /api/items` — 发布寻物启事 / 失物招领
- 鉴权：需 `campus_demo` 会话（`401 session_required`）；任意合法 `x-demo-role` 可调用（值非法 `403 role_required`）。归属：`type=found` → `<session>:finder`，`type=lost` → `<session>:loser`。
- 限流：`publish` 分组；支持 `Idempotency-Key`。请求体上限 `3,532,768` 字节。
- 请求字段：

| 字段 | 必填 | 约束 |
| :--- | :--- | :--- |
| `type` | 是 | `lost` / `found` |
| `title` | 是 | 去首尾空白后 1–90 字 |
| `description` | 是 | 去空白后 1–1000 字 |
| `category` | 是 | `ItemCategory` |
| `location` | 是 | `CampusLocation` |
| `campusPlaceId` | 否 | 合法地标 ID，且地标 `location` 须等于 `location` |
| `locationDetail` | 否 | ≤100 字 |
| `occurredAt` | 否 | ≤40 字，`Date.parse` 可解析；默认当前时间 |
| `color` | 否 | ≤30 字，默认 `""` |
| `tags` | 否 | 数组，原始长度 ≤8；每项非空 ≤30 字；服务端去重 |
| `imageUrl` | 否 | 合法 Data URL（JPEG/PNG/WebP/GIF/BMP），或 ≤2048 字本地路径（以 `/` 开头、非 `//`、不含 `\`/`..`/控制字符/`?`/`#`），或 ≤2048 字无凭据 `https://` URL |
| `contactInfo` | `found` 是 | ≤25 字；`^(?:1\d{10}|[A-Za-z][A-Za-z0-9_-]{5,19})$`（11 位手机号或字母开头 6–20 位微信号）；不得出现在标题/描述/颜色/位置补充/标签中 |
| `secretHint` | 否（仅 `found`） | ≤400 字；分号/换行分隔 1–3 条有效线索，每条可用 `|` 分隔同义答案；不得仅复述公开字段 |
| `privatePlace` | 否（仅 `found`） | ≤100 字；不得复述公开字段 |
| `privateTime` | 否（仅 `found`） | ≤80 字；不得复述公开字段 |

- `type=lost` 时 `contactInfo/secretHint/privatePlace/privateTime` 会被忽略。`canVerify` 由服务端按可用的私有核验线索计算（至少 2 条）。
- 服务端副作用：Data URL 图片转存 `/uploads/...`（失败回滚并清理文件）→ 生成向量并入事务内 Outbox（失败由 `background_jobs` 异步补算）→ 双向匹配已有相反类型未结案记录（`score ≥ 60` 写站内通知）→ 刷新监控中的小智任务。
- `201` `{ "item": PublicItem }`；错误：`400 invalid_input`、`401 session_required`、`403 role_required`、`409 idempotency_conflict / idempotency_in_progress / idempotency_lease_expired`、`413 payload_too_large`、`429 rate_limited`。

#### 5) `GET /api/items/[id]` — 物品详情
- 无鉴权。`200` `{ "item": PublicItem }`；不存在 `404 item_not_found`。

#### 6) `PATCH /api/items/[id]` — 寻物启事标记「已找回」
- 鉴权：需会话；仅发布者，或 `x-demo-role: admin` 且携带有效 `x-campus-reset-token`。请求体默认 32 KB。
- Body：`{ "status": ItemStatus }`。仅支持 `type=lost` 且目标 `status="resolved"`；招领帖或旧状态流转拒绝。已是 `resolved` 时幂等返回当前物品。
- `200` `{ "item": PublicItem }`；错误：`400 invalid_input`（枚举非法）/`invalid_status`、`401 session_required`、`403 role_required`（身份头非法）/`item_update_forbidden`、`404 item_not_found`、`409 claim_flow_required`（非寻物帖）。

#### 7) `DELETE /api/items/[id]` — 下架删除帖子
- 鉴权同 `PATCH`。已完成交接（`item.status === "resolved"` 或关联认领存在 `resolvedAt`）禁止删除。
- 成功 `200` `{ "deleted": true, "itemId": "string" }`；级联清理该物品的 `claims`、`claimNotices`、小智任务 `initial/updates` 引用，并清理不再被其他物品引用的 `/uploads/...` 文件。
- 错误：`401 session_required`、`403 role_required`/`item_delete_forbidden`、`404 item_not_found`、`409 item_handoff_completed`。

### 2.3 AI 识图、匹配与小智对话

#### 8) `POST /api/ai/analyze-image` — 识图/文本特征提取（AI 帮填）
- 无鉴权；`ai` 限流；请求体上限 `3,532,768` 字节。
- Body：`description`（可选，≤1000 字）与 `imageBase64`（可选，JPEG/PNG/WebP/GIF，不含 BMP）至少一项。
- `200` `{ "title": string, "category": ItemCategory, "color": string, "tags": string[], "suggestedSecretHint": string, "usedMock": boolean }`。
- 错误：`400 invalid_input`、`413 payload_too_large`、`429 rate_limited`。

#### 9) `POST /api/ai/match` — 跨模态匹配（搜索或帖子互配）
- 无鉴权；`ai` 限流；请求体上限 `3,532,768` 字节。
- 搜索模式（未传 `itemId`）：`description`（≤1000 字）与 `imageBase64`（JPEG/PNG/WebP/BMP/GIF）至少一项；`targetType` 可选枚举，未传时按文本是否含「捡到/拾到/找失主」等推断（命中 → `lost`，否则 `found`）。
- 帖子互配模式（传 `itemId`，非空 ≤80 字）：匹配相反类型且结案状态一致的记录；首次存在 `score ≥ 55` 的匹配时写入 `firstMatchedAt`。物品不存在 `404 item_not_found`。
- `200` `MatchResult`：`{ "matches": DiscoveryMatch[], "usedMock": boolean, "targetType"?: "lost | found" }`（仅搜索模式带 `targetType`）。`DiscoveryMatch`：`{ item: PublicItem, score: 0–100 整数（上限 98）, method: "embedding" | "tags", vector?: number, tags?: number, category?: number, location?: number, time?: number, reason: string }`，缺失维度字段省略；最多返回 5 条（可见阈值 `score ≥ 52`），按 `score` 降序，`embedding` 直出时 `usedMock=false`。
- 错误：`400 invalid_input`、`404 item_not_found`、`413 payload_too_large`、`429 rate_limited`。

#### 10) `POST /api/ai/verify` — 已废弃入口
- 无鉴权、不读请求体；固定返回 `409 claim_flow_required`（`"请从物品详情进入认领验证。"`），统一收口到 `/api/claims`。

#### 11) `POST /api/agent` — 小智多轮对话与监控任务
- 鉴权：需会话（`401 session_required`）；`ai` 限流；请求体上限 `3,532,768` 字节。限流先于会话校验。
- Body：

```json
{
  "id": "32位小写十六进制",
  "draft": {
    "intent": "lost | found（可选）",
    "details": { "item": "≤90", "features": "≤220", "color": "≤30", "place": "≤120", "time": "≤80", "category": "ItemCategory（可选）" },
    "asked": ["item", "features", "place", "time"],
    "pending": "item | features | place | time（可选）"
  },
  "message": "≤500字（与 imageBase64 至少一项）",
  "imageBase64": "JPEG/PNG/WebP/GIF（与 message 至少一项）",
  "history": [{ "role": "user | assistant", "text": "string" }]
}
```

- 校验细节：`id` 必填 32 位小写 hex；`draft` 与 `draft.details` 必填对象；`asked` 必填数组长度 ≤4，元素及 `pending` 仅限 `item/features/place/time`；`details` 字段经安全过滤（命中风控的字段被丢弃）；`history` 可选，服务端清洗后最多保留末 12 条、每条 ≤400 字，传给模型时取末 6 条。
- `200` `AgentTurnResult`：`{ "draft": AgentDraft, "reply": string, "task"?: AgentTask }`。
  - `AgentTask`: `{ "id", "intent"?, "details", "initial": DiscoveryMatch[], "updates": DiscoveryMatch[] }`（查询结果已过滤仍存在且未结案的候选物品）。
  - 信息不足仍在追问时 `ready=false`，通常只返回 `draft/reply`；若本会话已有该任务则附带当前 `task`。命中输入安全拦截时直接返回 `draft` 与固定安全回复，无 `task`。任务创建/线索更新成功时返回 `task`。
- 错误：`400 invalid_input`、`401 session_required`、`404 agent_task_missing`（任务已失效）、`413 payload_too_large`、`429 rate_limited`。

#### 12) `GET /api/agent?task=<32位小写hex>` — 轮询小智监控任务
- 鉴权：需会话（`401 session_required`）；独立 `poll` 分组限流（45/会话·分、180/IP·分）。
- Query `task` 必填且为 32 位小写 hex；任务按会话隔离。成功 `200` 直接返回 `AgentTask`（不包外层字段）；缺失/越权/被淘汰任务 `404 agent_task_missing`；参数非法 `400 invalid_input`；`429 rate_limited`。

### 2.4 认领验证、拾主复核与个人中心

#### 13) `GET /api/claims?itemId=<id>` — 查询当前失主认领进度
- 鉴权：需会话且 `x-demo-role: loser`（`401 session_required` / `403 role_required`）。
- Query `itemId` 必填 ≤80 字；物品不存在 `404 item_not_found`。
- `200` `ClaimProgress`：

```json
{
  "phase": "ready | answering | manual | pending | approved | rejected | resolved | unavailable",
  "itemStatus": "open | verifying | claimed | resolved",
  "failures": 0,
  "remaining": 3,
  "score": 2,
  "question": { "text": "题干", "options": ["选项"], "number": 1, "total": 3, "round": "uuid" },
  "contactInfo": "仅 phase 为 approved / resolved 时返回",
  "note": "仅 approved / resolved 且已验证时返回",
  "claimantConfirmed": false,
  "finderConfirmed": false
}
```

`remaining` 恒为 `3 - failures`；`score`、`question` 及 `question.options`（开放题无选项）按阶段出现；`contactInfo/note/claimantConfirmed/finderConfirmed` 仅在 `approved/resolved` 阶段出现。

#### 14) `POST /api/claims` — 失主认领动作
- 鉴权：需会话且 `x-demo-role: loser`；普通 JSON 上限 32 KB；支持 `Idempotency-Key`。
- Body 公共字段：`itemId`（必填 ≤80 字）、`action`（必填 `start | answer | manual | note | received`），按动作追加：

| `action` | 追加字段 | 说明 |
| :--- | :--- | :--- |
| `start` | 无 | `phase=ready` 时生成一轮最多 3 题（纯特征帖首题可为开放题），返回题目；其他阶段原样返回当前进度。物品类型/结案状态不符 `409 claim_unavailable`；物品线索在出题后变化 `409 claim_item_changed`。 |
| `answer` | `round`（≤36 字）、`number`（严格等于 1/2/3）、`answer`（≤240 字） | 须与当前轮次及顺序一致，否则返回当前进度不变（200）。整轮提交后判分：答对 ≥2 题直接通过并置物品 `claimed`；未通过累计 `failures`，达 3 次锁定自动验证并转人工复核（`admin` 通知）。 |
| `manual` | `evidence`（≤600 字） | 物品有自动核验线索时须先失败至少 1 次；无自动线索可直接申请，否则 `409 manual_unavailable`。提交后 `phase=pending`，通知拾主。 |
| `note` | `note`（≤200 字） | 仅在 `approved/resolved` 后可用（否则 `403 claim_required`）；每认领仅允许 1 条，重复 `409 note_exists`。 |
| `received` | 无 | 仅在 `approved/resolved` 后可用（否则 `403 claim_required`）；登记失主确认，若拾主也已 `handed` 则物品转 `resolved` 并为拾主记账 +10 积分。 |

- `200` 返回最新 `ClaimProgress`。
- 错误：`400 invalid_input`、`400 invalid_idempotency_key`、`401 session_required`、`403 role_required` / `claim_required`、`404 item_not_found`、`409 claim_unavailable / claim_item_changed / manual_unavailable / note_exists / idempotency_conflict / idempotency_in_progress / idempotency_lease_expired`、`413 payload_too_large`。

#### 15) `PATCH /api/claims/[id]` — 拾主复核裁决与交接确认
- 鉴权：需会话且 `x-demo-role: finder`；普通 JSON 上限 32 KB；支持 `Idempotency-Key`。
- Body：`{ "action": "approve" | "reject" | "handed" }`。
  - `approve`：仅人工复核 `pending` 申请可裁决；通过后认领 `approved`、物品 `claimed`，同物品其他 `pending` 申请自动 `rejected`，解锁失主联系方式/留言并通知失主。
  - `reject`：拒绝人工复核申请并通知失主。
  - `handed`：须认领已 `approved`；登记拾主确认，若失主也已 `received` 则事务内将物品置 `resolved`，并向 `point_ledger` 记拾主 +10 积分（唯一约束防重复）。
- `200` `{ "item": PublicItem }`（物品最新公开状态）。
- 错误：`400 invalid_input`、`400 invalid_idempotency_key`、`401 session_required`、`403 role_required`、`404 claim_not_found / item_not_found`、`409 claim_pending`（`handed` 时尚未通过）、`claim_closed`（`approve/reject` 时申请已处理或非人工复核）、`claim_unavailable`（物品状态不允许通过）、`idempotency_conflict / idempotency_in_progress / idempotency_lease_expired`、`413 payload_too_large`。

#### 16) `GET /api/me` — 个人中心聚合数据
- 鉴权：需会话；按 `x-demo-role`（默认 `loser`）返回对应视角。
- `200` `MyCampus`：

```json
{
  "posts": ["PublicItem"],
  "myClaims": ["ClaimReviewEntry"],
  "reviews": ["ClaimReviewEntry"],
  "notifications": [{ "id": "", "itemId": "", "title": "", "text": "", "createdAt": "" }],
  "points": 0
}
```

`ClaimReviewEntry`：`{ id, item: PublicItem, phase: "pending" | "approved" | "rejected" | "resolved", evidence?, note?, claimantConfirmed?, finderConfirmed? }`。`points` 在拾主视角优先取 `point_ledger` 累计值，否则从已解决认领推算；通知按时间倒序。错误：`401 session_required`、`403 role_required`。

### 2.5 数据看板、管理员与上传资源

#### 17) `GET /api/stats` — 公开校园统计
- 无鉴权。
- `200` `StatsSummary`：

```json
{
  "totalItems": 18,
  "resolvedCount": 3,
  "resolveRate": 0.1667,
  "averageMatchDurationMs": 5400000,
  "byLocation": { "图书馆": 4, "教学楼": 3, "食堂": 3, "操场": 3, "宿舍区": 3, "其他": 2 },
  "byCategory": { "电子数码": 4, "证件卡包": 3, "生活用品": 5, "书籍文具": 2, "衣物饰品": 3, "其他": 1 }
}
```

`resolveRate` 为 0–1；`averageMatchDurationMs` 为有 `firstMatchedAt` 样本的平均毫秒数，无样本为 `null`；`byLocation/byCategory` 始终包含全部枚举键（无记录为 0）。

#### 18) `GET /api/admin/diagnostics` — 管理员运行诊断
- 鉴权：需会话且 `x-demo-role: admin`（`401 session_required` / `403 role_required`）；**不需要** `x-campus-reset-token`。
- `200` `AdminDiagnostics`：

```json
{
  "storage": { "engine": "sqlite | json | memory", "schemaVersion": 3, "journalMode": "wal" },
  "tables": { "items": 18, "claims": 0, "point_ledger": 0, "agent_tasks": 0, "claim_notices": 0, "background_jobs": 0, "audit_logs": 0 },
  "jobs": { "pending": 0, "running": 0, "completed": 0, "failed": 0 },
  "telemetry": {
    "uptimeSec": 0,
    "http": { "totalRequests": 0, "error4xx": 0, "error5xx": 0, "p50Ms": 0, "p95Ms": 0, "avgMs": 0 },
    "ai": {
      "zhipu": { "calls": 0, "success": 0, "fallback": 0, "avgLatencyMs": 0 },
      "dashscope": { "calls": 0, "success": 0, "fallback": 0, "avgLatencyMs": 0 }
    },
    "match": { "runs": 0, "avgLatencyMs": 0, "avgHits": 0 }
  },
  "recentAudits": [
    { "id": 1, "requestId": "", "actorRole": "admin", "action": "", "resourceType": "", "resourceId": "", "outcome": "success | denied | failed", "createdAt": "" }
  ]
}
```

`tables` 在 SQLite 模式取 7 张业务表行数（`items/claims/point_ledger/agent_tasks/claim_notices/background_jobs/audit_logs`），JSON 模式按内存快照给出同类键；`storage.journalMode` 仅 SQLite 模式出现；`recentAudits` 最多最近 12 条脱敏记录。

#### 19) `POST /api/admin/reset` — 重置演示数据库
- 鉴权：需会话、`x-demo-role: admin`（否则 `401` / `403 role_required`），且 `x-campus-reset-token` 通过校验（否则 `403 admin_required`）。无请求体。
- `200` `{ "reset": true, "totalItems": 18 }`；恢复 18 条种子模拟数据，并按种子指纹复用 `seed-embeddings.json` 缓存向量。不清理既有上传文件。

#### 20) `GET /uploads/[...path]` — 读取本地上传图片
- 无鉴权；契约与安全规则见 1.4。成功 `200` 返回图片二进制与长期不可变缓存头；无效路径/穿越/缺失/超过 `2,000,000` 字节均 `404`。

---

## 3. 复刻要点清单

- 统一使用 JSON 驼峰字段、`PublicItem` 嵌套返回（`{ item }` 或列表 `items`），错误体固定 `{ error: { code, message, requestId } }`。
- `POST /api/items`、`POST /api/claims`、`PATCH /api/claims/[id]` 的幂等键与响应重放头需保留；其余写接口不读取 `Idempotency-Key`。
- 所有需要演示身份的接口先校验 Cookie，再校验 `x-demo-role`；`admin` 的高危操作额外校验 `CAMPUS_RESET_TOKEN`。
- 上传图片的落盘位置、`/uploads/...` 短路径、大小与像素上限、长期缓存头需与前端 `imageUrl` 兼容；迁移后数据库不再保存 Base64 图片正文。
- 列表默认全量、显式 `limit` 才分页；首页前端每次请求显式传 `limit=24` 并按 `nextCursor` 加载更多。
