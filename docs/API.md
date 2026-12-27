# 骑迹 · API 速查

> 适用于当前 `wzk` 分支。旧 `docs/api-contract.md` 属于上一代项目，已不再准确，请勿参考。

## 1. 通用约定

- **Base URL**：同源 `/api`。
- **错误响应**：`{ "error": { "code": "...", "message": "...", "requestId": "..." } }`。
- **请求追踪**：服务端为每个响应写入 `X-Request-Id`（可由请求头传入 6–64 位 `[A-Za-z0-9._-]`，否则生成 UUID）；普通 JSON 响应带 `Cache-Control: no-store`。
- **鉴权头/ Cookie**：
  - `campus_demo`：`POST /api/session` 下发 HttpOnly 随机 64 位 hex 会话 Cookie；普通业务接口需先建立会话，否则 `401 session_required`。
  - `x-demo-role`：`loser`（默认）| `finder`（旧兼容）| `admin`；不匹配期望角色返回 `403 role_required`。
  - 正式模式（`CAMPUS_DEMO_MODE=false`）下管理员请求还需 `x-admin-token` 或 `x-campus-reset-token`，匹配服务端 `CAMPUS_ADMIN_TOKEN || CAMPUS_RESET_TOKEN`；`/api/admin/reset` 始终需要管理员凭据。
- **幂等**：`POST /api/bikes`、`POST /api/items` 等写接口支持 `Idempotency-Key`（8–128 位）；24h 内同键同载荷重放原响应并带 `X-Idempotent-Replay: true`，同键异载荷返回 `409 idempotency_conflict`。
- **请求体限制与校验**：JSON 默认上限 32 KB，含图片上限约 3.5 MB；校验图片 Base64 与魔数；`publicImage` 仅允许 HTTPS、站内路径（`/` 开头且非 `//`）或图片 Data URL。
- **限流**：AI 写接口 60s 滑动窗口（会话 45 / IP 180）；治理写接口独立限额；超限返回 `429` 与 `Retry-After`。

## 2. 接口分组

### 2.1 会话、健康与基础数据

| 方法与路径 | 说明 |
| :--- | :--- |
| `POST /api/session` | 若当前无 `campus_demo` Cookie 则下发 HttpOnly 会话，返回 `{ ready: true }` |
| `GET /api/health` | `{ ok: true, itemsCount, embeddedCount, openCount, resolvedCount, zhipuConfigured, dashscopeConfigured, resetEnabled, storageMode }`；`storageMode` 仅 `file\|memory` |
| `GET /api/me` | 当前会话学生视角汇总（车辆/挪车提醒/上报等）；管理员可用性见页面实际调用 |
| `GET /api/stats` | 旧 items 统计（`totalItems/resolvedCount/byLocation/byCategory/...`） |
| `GET /api/parking-zones` | 停放区统一真实治理统计（`computeParkingZoneStats`，不含旧共享单车偏置） |

### 2.2 车辆档案、扫码与挪车

| 方法与路径 | 鉴权 | 说明 |
| :--- | :--- | :--- |
| `GET /api/bikes` | 会话 | 学生返回自己名下车辆（+演示车），管理员返回全校 |
| `POST /api/bikes` | 会话 | 登记车辆；车架号完整（≥8 位）全局唯一、短后缀按车主唯一；重复返回 409；支持幂等；可选授权 `matchScenes` 生成 `sceneVector` |
| `GET /api/bikes/[id]` | 公开 | 公开字段白名单：`id, brand, vehicleType, color, imageUrl, createdAt`；`?thumbnail=1` 返回 96×96 WebP |
| `DELETE /api/bikes/[id]` | 车主/管理员 | 注销车辆；存在未结违停工单时返回 409 |
| `POST /api/bikes/[id]/messages` | 会话 | 公开扫码留言 / 挪车提醒（不泄露车主隐私） |
| `PATCH /api/bikes/[id]/messages` | 车主本人 | 确认「我已挪走」，一对一关闭对应 `notified` 违停工单；重复确认幂等 |

### 2.3 违停治理

| 方法与路径 | 鉴权 | 说明 |
| :--- | :--- | :--- |
| `GET /api/violations` | 公开/会话 | 公开列表（`publicViolation` 白名单）；会话支持 `?scope=mine` 查看本人上报 |
| `POST /api/violations` | 会话 | 随手拍上报（类型/地点/描述/照片）；配置 `DASHSCOPE_API_KEY` 时生成 `photoVector` |
| `PATCH /api/violations/[id]` | 管理员 | `notify`（需 `linkedBikeId`，同车幂等、换车 409）、`resolve`（结案并标记关联待办 `admin_closed`）、`merge`（有巡查历史 409）、`separate` |
| `GET /api/violations/duplicates` | 管理员 | 疑似重复 `pending` 工单对（最多 30 对） |

### 2.4 僵尸车四阶段

| 方法与路径 | 鉴权 | 说明 |
| :--- | :--- | :--- |
| `GET /api/zombies` | 公开/会话 | 默认公开列表；`?scope=student` 返回本人上报及公示/暂存车辆；`?scope=admin` 需管理员并附带脱敏 `early`。**排序：未清理在前，`cleared` 最后** |
| `POST /api/zombies` | 会话 | 上报疑似长期占位车辆，初始 `stage: "reported"` |
| `PATCH /api/zombies/[id]` | 管理员 | 仅允许相邻推进 `reported→public_notice→impounded→cleared`；跳级/回退 409；`public_notice` 写入 7 天 `noticeUntil`；未到期进入 `impounded` 必填 `reason` 并记 `earlyTransfer`；`cleared` 为终态。管理端「上报已清理」即提交 `{ stage: "cleared" }` |

### 2.5 迁移公告

| 方法与路径 | 鉴权 | 说明 |
| :--- | :--- | :--- |
| `GET /api/relocations` | 公开 | 返回 `!withdrawn` 摘要（不含图片/向量/内部 ID/history） |
| `POST /api/relocations` | 管理员 | 创建批次：地点、去向、数量、已发生迁移时间、原因、前后照片 1–3 张；可传 `ticketIds` 同时结案同地点未结工单；重复提交同批次幂等返回原摘要 |
| `PATCH /api/relocations` | 管理员 | `action: correct\|end\|withdraw`，必须带匹配 `revision`（`updatedAt ?? publishedAt`）否则 409；`correct` 数量不得少于已关联车辆数；`withdraw` 后详情 404；`end` 隐藏取车地点；不自动重开已结工单 |
| `POST /api/relocations/search` | 会话 | 上传照片检索近 90 天未结束/未撤回公告；有 Key 走向量相似，无 Key 仅完全相同照片匹配 |

### 2.6 旧 items 兼容接口（仍被脚本依赖）

| 方法与路径 | 说明 |
| :--- | :--- |
| `GET /api/items`、`GET /api/items/[id]` | 公开 items 列表/详情（`publicItem` 白名单，`found` 类型隐藏额外字段，`canVerify` 恒 false） |
| `POST /api/items` | 发布 items（支持幂等 + 异步向量补算）；当前 UI 无页面使用，但 `seed.ts`、`eval:ai`、`verify:live`、`test-enterprise` 依赖 |
| `PATCH /api/items/[id]` | 修改/结案兼容逻辑 |
| `DELETE /api/items/[id]` | 下架兼容逻辑 |

### 2.7 AI 与助手

| 方法与路径 | 说明 |
| :--- | :--- |
| `POST /api/agent/service` | 当前 `/agent` 页面使用：规则优先匹配服务，规则全未命中时调用智谱从白名单选工具；返回 `{ text, rows, report?, filters? }`，由本地数据生成，不执行模型生成查询/链接 |
| `GET/POST /api/agent` | 多轮 AI 对话/寻车任务接口（`agent-dialogue.ts` / `agent-tasks.ts`），当前 UI 未调用，保留能力 |
| `POST /api/ai/analyze-image` | 智谱识图/违停识别（`mode=item\|violation`），当前页面无直接调用 |
| `POST /api/ai/match` | 物品匹配：带 `itemId` 走本地 `matchPostedItem`；带描述/图片走 `searchMatches`（可调智谱提取线索） |

> `/api/ai/verify` 路由文件已删除，不再存在。

### 2.8 管理运维

| 方法与路径 | 鉴权 | 说明 |
| :--- | :--- | :--- |
| `GET /api/admin/diagnostics` | 管理员 | 存储引擎/版本、表行数、后台任务队列、遥测指标、最近审计 |
| `GET /api/admin/operations` | 管理员 | 工作台快照（巡查任务/车辆档案/通知等）；`?hours=&from=&to=&type=&limit=&cursor=` 等车辆历程分页参数 |
| `POST /api/admin/operations` | 管理员 | 巡查任务 `claim\|release\|finish` |
| `POST /api/admin/reset` | 管理员凭据 | 重置演示数据；演示/正式模式都需要管理员凭据 |

### 2.9 已停用兼容接口

| 方法与路径 | 说明 |
| :--- | :--- |
| `GET/POST /api/claims` | 固定返回 `410 { error: { code: "retired", message: "线上认领已停用，请查看迁移公告…" } }`，直接返回未走统一 `respond`（无 `X-Request-Id`/`Cache-Control`） |
| `PATCH /api/claims/[id]` | 返回 410；该 route 只导出 `PATCH`，`GET /api/claims/[id]` 实际为 405（文档旧表述“统一 410”不准确） |

## 3. 公开字段白名单摘要

- **公开车辆**：`id, brand, vehicleType, color, imageUrl, createdAt`（不含 `frameNumber`、`ownerId`、完整联系方式）
- **公开违停**：剔除 `reporterId, patrol, photoVector, reports, separateIds`；返回 `reportCount`、`linkedBikeId`、`notifiedAt`、`resolutionNote`、`resolvedAt` 等
- **公开僵尸车**：剔除 `reporterId, earlyTransfer`
- **公开迁移摘要**：剔除 `before, after, vectors, ticketIds, bikeIds, history`
- **公开 items**：剔除 `ownerId, embedding, secretHint, privatePlace, privateTime, contactInfo`；`found` 类型额外隐藏 `locationDetail/color/tags`，私密线索泄露时标题/描述替换为类别占位

## 4. 接口文件索引

全部位于 `src/app/api/`：

- `_http.ts`（`ApiError/json/respond/getRequestId`）、`_session.ts`（会话与角色）、`_validation.ts`（体/图片校验）、`_rate-limit.ts`（滑动窗口限流）、`_items.ts`（`findItem`）
- `session/route.ts`、`health/route.ts`、`me/route.ts`、`stats/route.ts`、`parking-zones/route.ts`
- `bikes/route.ts`、`bikes/[id]/route.ts`、`bikes/[id]/messages/route.ts`
- `violations/route.ts`、`violations/[id]/route.ts`、`violations/duplicates/route.ts`
- `zombies/route.ts`、`zombies/[id]/route.ts`
- `relocations/route.ts`、`relocations/search/route.ts`
- `items/route.ts`、`items/[id]/route.ts`
- `agent/route.ts`、`agent/service/route.ts`、`ai/analyze-image/route.ts`、`ai/match/route.ts`
- `admin/diagnostics/route.ts`、`admin/operations/route.ts`、`admin/reset/route.ts`
- `claims/route.ts`、`claims/[id]/route.ts`（兼容 410/405）
