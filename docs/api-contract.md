# 智寻校园 · 全量 API 契约文档（Spring Boot 复刻依据）

> 本文档完整列出当前 Next.js 后端全部 **14 个路由文件（17 个 HTTP 端点）** 的路径、方法、鉴权约定、请求/响应字段、状态码与错误码。前后端分离重构为 Spring Boot 时，应保持路径与 JSON 契约兼容（或同步更新 `src/lib/api-client.ts`）。

---

## 1. 通用约定

### 1.1 请求头与会话机制

| Header / Cookie | 适用范围 | 说明 |
| :--- | :--- | :--- |
| `Cookie: campus_demo=<64位小写十六进制>` | 需要演示身份的接口 | 由 `POST /api/session` 下发的 `HttpOnly; SameSite=Lax; Path=/; Max-Age=7776000` 演示会话 Cookie |
| `x-demo-role` | 需要演示身份的接口 | 枚举 `loser`（默认）\| `finder` \| `admin`，服务端构造逻辑操作者 ID：`<session>:<role>` |
| `x-campus-reset-token` | 管理员高危接口 | 仅与服务端 `CAMPUS_RESET_TOKEN` 通过 `timingSafeEqual` 比对通过才授予管理员特权 |
| `Idempotency-Key` | `POST /api/items`、`POST /api/claims`、`PATCH /api/claims/[id]` | 可选幂等键；命中重放时返回原状态码与响应体，并附带响应头 `X-Idempotent-Replay: true`；同键不同载荷返回 `409 idempotency_conflict` |
| `X-Request-Id` | 全部接口 | 请求可传 6–64 位 `[A-Za-z0-9._-]`，否则服务端生成 UUID 并在响应头回传 `X-Request-Id` |

### 1.2 响应通用头与限流

- 所有 API 响应默认携带 `Cache-Control: no-store`、`X-Request-Id`。
- **限流接口**：`POST /api/ai/analyze-image`、`POST /api/ai/match`、`POST /api/agent` 共用滑动窗口 `60s` 限流（每会话 `45 次/分`、同 IP `180 次/分`）；`GET /api/agent` 轮询独立分组计数。`POST /api/items` 使用独立发布分组（每会话 `20 次/分`、同 IP `60 次/分`）。超限返回 `429` + `Retry-After`（秒）。
- **请求体大小限制**：普通 JSON `32,768` 字节（32 KB）；含图片 Base64 接口 `3,532,768` 字节（Base64 正文上限 `3,500,000` 字符，且必须通过 JPEG/PNG/WebP/GIF/BMP 魔数头校验）。
- **图片文件存储**：`POST /api/items` 收到 Base64 图片后会校验格式、限制像素并重编码为 WebP，落盘到持久化数据目录 `uploads/items/YYYY/MM/<uuid>.webp`，数据库仅保存 `/uploads/items/...` 路径；通过 `GET /uploads/...` 读取（长期不可变缓存）。

### 1.3 统一错误响应格式

```json
{
  "error": {
    "code": "invalid_input",
    "message": "面向用户的中文错误提示",
    "requestId": "uuid-or-client-request-id"
  }
}
```

### 1.4 共享枚举定义

- `PostType`: `"lost" | "found"`
- `ItemStatus`: `"open" | "verifying" | "claimed" | "resolved"`
- `ItemCategory`: `"电子数码" | "证件卡包" | "生活用品" | "书籍文具" | "衣物饰品" | "其他"`
- `CampusLocation`: `"图书馆" | "教学楼" | "食堂" | "操场" | "宿舍区" | "其他"`
- `CampusPlaceId`: 24 个莆田学院真实地标 ID（详见 `src/types/api.ts` `CAMPUS_PLACES`，如 `library`、`weizhuang-dining`、`hongwen`、`central-field`、`linlu-dorm`、`east-dining` 等）
- `PublicItem`（任何对外接口禁止返回 `contactInfo`、`secretHint`、`privatePlace`、`privateTime`、`embedding`、`ownerId`）：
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
    "occurredAt": "ISO-8601 string",
    "color": "string",
    "tags": ["string"],
    "imageUrl": "string (optional)",
    "status": "ItemStatus",
    "isDemo": true,
    "canVerify": true,
    "createdAt": "ISO-8601 string",
    "updatedAt": "ISO-8601 string"
  }
  ```

---

## 2. 接口明细（14 个路由 / 17 个端点）

### 2.1 会话与健康检查

#### 1) `POST /api/session` — 初始化演示会话
- **鉴权**：无。
- **请求体**：无。
- **响应 `200`**：`{ "ready": true }`，若尚无合法 `campus_demo` Cookie 则 `Set-Cookie` 下发 64 位随机十六进制会话 ID。

#### 2) `GET /api/health` — 系统健康自检（公开只读，不泄露密钥与敏感路径）
- **鉴权**：无。
- **响应 `200`**：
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
  - `storageMode`: `"file" | "memory"`（SQLite 与 JSON 持久化均报告 `"file"`）。

---

### 2.2 物品广场与帖子管理

#### 3) `GET /api/items` — 广场列表查询与筛选
- **鉴权**：无。
- **Query 参数**（全部可选）：
  - `type`: `lost | found`
  - `location`: `CampusLocation`
  - `campusPlaceId`: `CampusPlaceId`（非法值返回 `400 invalid_input`）
  - `category`: `ItemCategory`
  - `status`: `ItemStatus`
  - `q`: 关键词（最长 `160` 字符）
- **响应 `200`**：`{ "items": PublicItem[], "total": number }`（按创建时间倒序）。
- **错误码**：`400 invalid_input`。

#### 4) `POST /api/items` — 发布寻物启事 / 失物招领
- **鉴权**：需 `campus_demo` 会话（`401 session_required`），任意演示角色均可调用（写入归属：`type=found` 绑定 `<session>:finder`，`type=lost` 绑定 `<session>:loser`）。
- **幂等**：支持 `Idempotency-Key`（摘要覆盖公开字段、图片与私有字段 SHA-256）。
- **请求体**（最大 3.5 MB）：
  ```json
  {
    "type": "found",
    "title": "黑色折叠伞（必填，≤90字）",
    "description": "描述（必填，≤1000字）",
    "category": "生活用品",
    "location": "图书馆",
    "campusPlaceId": "library（可选，须与 location 一致）",
    "locationDetail": "三楼靠窗（可选，≤100字）",
    "occurredAt": "ISO-8601（可选，默认当前时间）",
    "color": "黑色（可选，≤30字）",
    "tags": ["折叠伞（可选，≤8项，每项≤30字）"],
    "imageUrl": "Base64 Data URL（入库转存为 /uploads/items/.../.webp）、本地路径 /images/... 或 HTTPS（可选）",
    "contactInfo": "found 必填：11位手机号或字母开头6–20位微信号（≤25字，禁止出现在公开字段中）",
    "secretHint": "found 可选：≤400字，分号/换行分隔，1–3条隐藏线索",
    "privatePlace": "found 可选：≤100字，不得重复公开文本",
    "privateTime": "found 可选：≤80字，不得重复公开文本"
  }
  ```
- **服务端副作用**：图片经 `sharp` 重编码为 WebP 保存到数据目录 `uploads/items/YYYY/MM/`（失败清理临时文件，删除帖子时清理未被引用的图片）→ 生成 768 维向量（失败入 Outbox 异步补算）→ 双向匹配已有相反类型记录（分值 `>= 60` 写站内通知）→ 推送匹配的小智监控任务。
- **响应 `201`**：`{ "item": PublicItem }`（其中 `imageUrl` 为 `/uploads/...` 短路径）。
- **错误码**：`400 invalid_input`、`401 session_required`、`409 idempotency_conflict` / `idempotency_in_progress`、`413 payload_too_large`、`429 rate_limited`。

#### 5) `GET /api/items/[id]` — 物品详情
- **鉴权**：无。
- **响应 `200`**：`{ "item": PublicItem }`（不含任何私密线索或联系方式）。
- **错误码**：`404 not_found`。

#### 6) `PATCH /api/items/[id]` — 失主标记寻物启事「已找回」结案
- **鉴权**：需会话，且为该帖发布者或持有有效 `x-campus-reset-token` 的 `admin`。
- **请求体**：`{ "status": "resolved" }`
- **业务规则**：仅允许 `type === "lost"` 且目标状态为 `"resolved"`；招领帖必须走认领交接流程。
- **响应 `200`**：`{ "item": PublicItem }`。
- **错误码**：`400 invalid_status` / `invalid_input`、`401 session_required`、`403 item_update_forbidden`、`404 not_found`、`409 claim_flow_required`。

#### 7) `DELETE /api/items/[id]` — 下架删除帖子
- **鉴权**：需会话，且为该帖发布者或持有有效 `x-campus-reset-token` 的 `admin`。
- **业务规则**：已完成交接（`status === "resolved"` 或关联认领已有 `resolvedAt`）的帖子禁止下架；删除时级联清理关联 `claims`、`claimNotices` 与 `agentTasks` 里的匹配引用。
- **响应 `200`**：`{ "deleted": true, "itemId": "string" }`。
- **错误码**：`401 session_required`、`403 item_delete_forbidden`、`404 not_found`、`409 item_handoff_completed`。

---

### 2.3 AI 识图、匹配与小智对话

#### 8) `POST /api/ai/analyze-image` — 识图自动填表
- **鉴权**：无（受 AI 限流保护）。
- **请求体**：`{ "imageBase64"?: "Base64 Data URL（支持 JPEG/PNG/WebP/GIF）", "description"?: "≤1000字" }`（二选一必填）。
- **响应 `200`**：
  ```json
  {
    "title": "黑色折叠伞",
    "category": "生活用品",
    "color": "黑色",
    "tags": ["黑色", "雨伞", "折叠"],
    "suggestedSecretHint": "建议补充一处未公开细节...",
    "usedMock": false
  }
  ```
- **错误码**：`400 invalid_input`、`413 payload_too_large`、`429 rate_limited`。

#### 9) `POST /api/ai/match` — 跨模态智能匹配（文字/以图搜图 或 帖子立即匹配）
- **鉴权**：无（受 AI 限流保护）。
- **请求体（二选一模式）**：
  - 搜索模式：`{ "description"?: "≤1000字", "imageBase64"?: "Base64 Data URL（支持 BMP）", "targetType"?: "lost | found" }`（`description` 与 `imageBase64` 至少一项；未传 `targetType` 时按文本中是否含“捡到/找失主”等词自动推断）。
  - 帖子互配模式：`{ "itemId": "string（≤80字）" }`（自动匹配相反类型且同结案状态的物品，首次命中 `score >= 55` 时记录 `firstMatchedAt`）。
- **响应 `200`**：
  ```json
  {
    "matches": [
      {
        "item": { "...": "PublicItem" },
        "score": 92,
        "method": "embedding",
        "vector": 94,
        "tags": null,
        "category": 100,
        "location": 100,
        "time": 88,
        "reason": "外观与特征高度吻合（94%），同属「生活用品」，同在李文正图书馆，发生时间接近。"
      }
    ],
    "usedMock": false,
    "targetType": "found"
  }
  ```
- **错误码**：`400 invalid_input`、`404 not_found`、`413 payload_too_large`、`429 rate_limited`。

#### 10) `POST /api/ai/verify` — 已废弃旧入口（统一收口至 `/api/claims`）
- **响应 `409`**：`{ "error": { "code": "claim_flow_required", "message": "请从物品详情进入认领验证。" } }`。

#### 11) `POST /api/agent` & `GET /api/agent` — 小智多轮对话与持续监控任务
- **鉴权**：需 `campus_demo` 会话（`401 session_required`），任务与照片草稿严格按 `session` 隔离；受限流保护。
- **`POST /api/agent` 请求体**：
  ```json
  {
    "id": "32位小写十六进制任务ID",
    "draft": {
      "intent": "lost | found (optional)",
      "details": { "item": "", "features": "", "color": "", "place": "", "time": "", "category": "" },
      "asked": ["item", "features", "place", "time"],
      "pending": "place (optional)"
    },
    "message": "≤500字（与 imageBase64 二选一）",
    "imageBase64": "Base64 Data URL（可选）",
    "history": [{ "role": "user | assistant", "text": "string" }]
  }
  ```
- **`POST /api/agent` 响应 `200`**：
  ```json
  {
    "draft": { "...": "AgentDraft" },
    "reply": "小智回复文本",
    "task": {
      "id": "32位hex",
      "intent": "lost",
      "details": {},
      "initial": ["DiscoveryMatch[]"],
      "updates": ["DiscoveryMatch[]"]
    }
  }
  ```
- **`GET /api/agent?task=<32位hex>` 响应 `200`**：返回当前会话下的 `AgentTask`（含后续推送的 `updates`）。
- **错误码**：`400 invalid_input`、`401 session_required`、`404 agent_task_missing`、`413 payload_too_large`、`429 rate_limited`。

---

### 2.4 认领验证、拾主复核与个人中心

#### 12) `GET /api/claims` & `POST /api/claims` — 失主认领验证、人工申诉、交接留言与确认收货
- **鉴权**：需会话且 `x-demo-role: loser`（`401 session_required` / `403 role_required`）。
- **`GET /api/claims?itemId=<id>`**：查询当前失主对该招领物品的认领进度 `ClaimProgress`。
- **`POST /api/claims`（支持 `Idempotency-Key`）请求体**（按 `action` 区分）：
  - 开始/换题：`{ "action": "start", "itemId": "string" }`
  - 提交单题答案：`{ "action": "answer", "itemId": "string", "round": "string", "number": 1 | 2 | 3, "answer": "≤240字" }`
  - 提交人工复核：`{ "action": "manual", "itemId": "string", "evidence": "≤600字" }`（有隐藏线索物品需先尝试 1 次验证或无自动线索时直接申请）
  - 交接留言（通过后，仅限 1 条）：`{ "action": "note", "itemId": "string", "note": "≤200字" }`
  - 确认已收到物品：`{ "action": "received", "itemId": "string" }`
- **响应 `200`（`ClaimProgress`）**：
  ```json
  {
    "phase": "ready | answering | manual | pending | approved | rejected | resolved | unavailable",
    "itemStatus": "open | verifying | claimed | resolved",
    "failures": 0,
    "remaining": 3,
    "score": 2,
    "question": { "text": "题干", "options": ["A", "B", "C", "D"], "number": 1, "total": 3, "round": "uuid" },
    "contactInfo": "仅 phase 为 approved 或 resolved 时返回",
    "note": "仅通过后返回",
    "claimantConfirmed": false,
    "finderConfirmed": false
  }
  ```
- **错误码**：`400 invalid_input`、`401 session_required`、`403 role_required` / `claim_required`、`404 not_found`、`409 claim_unavailable` / `claim_item_changed` / `manual_unavailable` / `note_exists` / `idempotency_conflict`。

#### 13) `PATCH /api/claims/[id]` — 拾主人工复核裁决与确认交接
- **鉴权**：需会话且 `x-demo-role: finder`（`401` / `403`）；支持 `Idempotency-Key`。
- **请求体**：`{ "action": "approve" | "reject" | "handed" }`
  - `approve`：通过人工复核，将物品置为 `claimed`，拒绝同物品其他待处理申请，解锁失主联系方式并通知失主。
  - `reject`：拒绝人工复核并通知失主。
  - `handed`：拾主确认已交接物品；若失主也已 `received`，事务内将物品置为 `resolved` 并为拾主记账 `+10` 积分（`point_ledger` 唯一约束防重复）。
- **响应 `200`**：`{ "item": PublicItem }`。
- **错误码**：`400 invalid_input`、`401 session_required`、`403 role_required`、`404 claim_not_found` / `not_found`、`409 claim_pending` / `claim_closed` / `claim_unavailable`。

#### 14) `GET /api/me` — 个人中心聚合数据
- **鉴权**：需会话（按 `x-demo-role` 返回对应视角数据）。
- **响应 `200`（`MyCampus`）**：
  ```json
  {
    "posts": ["PublicItem[]"],
    "myClaims": ["ClaimReviewEntry[]"],
    "reviews": ["ClaimReviewEntry[]"],
    "notifications": [{ "id": "", "itemId": "", "title": "", "text": "", "createdAt": "" }],
    "points": 10
  }
  ```

---

### 2.5 数据看板与管理员接口

#### 15) `GET /api/stats` — 公开校园统计汇总
- **鉴权**：无。
- **响应 `200`（`StatsSummary`）**：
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

#### 16) `GET /api/admin/diagnostics` — 管理员运行诊断与审计摘要
- **鉴权**：需会话且 `x-demo-role: admin`。
- **响应 `200`（`AdminDiagnostics`）**：返回存储引擎与版本 `storage`、各表行数 `tables`、异步补偿任务队列汇总 `jobs`、HTTP/AI/匹配耗时指标 `telemetry`、最近 12 条脱敏审计记录 `recentAudits`。

#### 17) `POST /api/admin/reset` — 重置演示数据库
- **鉴权**：需会话、`x-demo-role: admin` **且** `x-campus-reset-token` 匹配服务端 `CAMPUS_RESET_TOKEN`（否则 `403 admin_required`）。
- **响应 `200`**：`{ "reset": true, "totalItems": 18 }`（重置后按种子内容指纹毫秒级恢复 18/18 条 768 维缓存向量）。
