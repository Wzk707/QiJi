# 后端接口与环境交接速查（BACKEND_HANDOFF）

> 最后核对 2026-12-24（HEAD `77995e4`）。本文只做速查，**不替代契约**；字段、状态码与错误码以 [docs/api-contract.md](docs/api-contract.md) 和源码为准。交接入口见 [docs/HANDOFF.md](docs/HANDOFF.md)，架构/数据层/AI 参数见 [docs/handoff-architecture.md](docs/handoff-architecture.md)，铁律见 [docs/handoff-rules.md](docs/handoff-rules.md)。

## 1. 启动与自检

```bash
npm ci && npm run dev        # 本地 http://localhost:3000；Node >= 20.9（推荐 24.x）
npm run build && npm run start

npm run typecheck && npm run lint && npm run build
npm run test:api && npm run test:enterprise && npm run eval:ai && npm run check:deploy
```

- **无 Key 可完整启动**：缺 `ZHIPU_API_KEY` 时识图/小智/核验辅助走本地规则（`usedMock: true`）；缺 `DASHSCOPE_API_KEY` 时匹配降级为标签/关键词召回，不返回 500。
- `test:api` 使用隔离临时 JSON 数据与空 Key，自启生产服务覆盖发布/认领/统计/重置与 AI 降级；`eval:ai` 默认离线；`check:deploy` 在 Key 为空或模拟向量覆盖不全时判“待处理”（上线前自检，失败属预期）。

## 2. 环境变量（仅列变量名，值放 `.env.local`，禁止入库或打印）

| 变量 | 说明 |
| :--- | :--- |
| `ZHIPU_API_KEY` | 可选。智谱 Key：`glm-4v-flash` 识图、`glm-4-flash` 对话/出题/辅助评分 |
| `DASHSCOPE_API_KEY` | 可选。阿里云百炼 Key：`tongyi-embedding-vision-flash`（768 维） |
| `AI_BASE_URL` / `AI_VISION_MODEL` / `AI_TEXT_MODEL` | 可选。默认 `https://open.bigmodel.cn/api/paas/v4`、`glm-4v-flash`、`glm-4-flash` |
| `CAMPUS_RESET_TOKEN` | 可选。配置后才启用 `/api/admin/reset` 及管理员强制改/删的 `x-campus-reset-token` 校验 |
| `CAMPUS_STORAGE_ENGINE` | 可选。`json`（最高优先级，强制 JSON，秒级回滚）或 `sqlite`（WAL） |
| `CAMPUS_SQLITE_FILE` | 可选。SQLite 路径，默认 `data/campus.sqlite`；设置后自动启用 SQLite |
| `CAMPUS_DATA_FILE` | 可选。JSON 路径（默认 `data/campus.json`）；以 `.sqlite/.sqlite3/.db` 结尾时按 SQLite 处理 |

- 引擎优先级：`CAMPUS_STORAGE_ENGINE=json` > `sqlite`/`CAMPUS_SQLITE_FILE`/SQLite 后缀 > 默认 JSON；无写权限或文件损坏才降级内存态（`/api/health` 显示 `storageMode="memory"`，数据随进程丢失）。
- 上传图片保存在数据文件同目录的 `uploads/`（`uploads/items/YYYY/MM/<uuid>.webp`），数据库只存 `/uploads/...`；`npm run db:backup` 会一并备份，恢复时按 `docs/阿里云部署与更新指南.md` 拷回；历史 Base64 用 `npm run images:migrate`。

## 3. 鉴权与会话约定

| 机制 | 说明 |
| :--- | :--- |
| `Cookie: campus_demo` | `POST /api/session` 下发的 64 位十六进制 HttpOnly 演示会话 |
| `x-demo-role` | `loser`（默认）/ `finder` / `admin` 演示视角，构造操作者 `<session>:<role>`。**它只是角色标识，不是管理员凭据** |
| `x-campus-reset-token` | 仅与 `CAMPUS_RESET_TOKEN` `timingSafeEqual` 匹配才授予管理员特权（重置、管理员强制改/删帖子） |
| `Idempotency-Key` | 可选，用于 `POST /api/items`、`POST /api/claims`、`PATCH /api/claims/[id]`；重放带 `X-Idempotent-Replay: true`，同键异参 `409 idempotency_conflict` |
| `X-Request-Id` | 全接口透传/生成并回传，错误体 `error.requestId` 同值 |

- 限流（60s 滑动窗口）：AI 三项（`/api/ai/analyze-image`、`/api/ai/match`、`POST /api/agent`）每会话 45/分、每 IP 180/分；发布 `POST /api/items` 每会话 20/分、每 IP 60/分；超限 `429` + `Retry-After`。
- 响应默认 `Cache-Control: no-store`；请求体普通 32 KB，含图片约 3.5 MB 且校验图片魔数。`PublicItem` 永不包含 `contactInfo`、`secretHint`、`privatePlace`、`privateTime`、`embedding`、`ownerId`。

## 4. 接口速查（14 个 API 路由文件 / 19 个端点 + 1 个 uploads 路由 = 20 端点）

| 方法 路径 | 鉴权 | 一句话说明 |
| :--- | :--- | :--- |
| `POST /api/session` | 无 | 下发/复用 `campus_demo` 会话 Cookie |
| `GET /api/health` | 无 | 物品/向量计数、Key 配置、`resetEnabled`、`storageMode` |
| `GET /api/items` | 无 | 列表筛选（`type/location/campusPlaceId/category/status/q`）；新可选 `limit`(1–100)+`cursor` 分页，不传返回全量 |
| `POST /api/items` | 会话 | 发布 lost/found；图片转 WebP 存 uploads；生成向量、双向匹配通知、推送小智任务；受发布限流 |
| `GET /api/items/[id]` | 无 | 公开详情（无私有字段） |
| `PATCH /api/items/[id]` | 会话（发布者或 admin+token） | 仅寻物启事可标记 `resolved`；招领须走认领交接 |
| `DELETE /api/items/[id]` | 会话（发布者或 admin+token） | 下架；已交接/已结案禁止；级联清理认领/通知/小智引用与孤儿图片 |
| `POST /api/ai/analyze-image` | 无（AI 限流） | 识图或按描述生成填表草稿 + `suggestedSecretHint` |
| `POST /api/ai/match` | 无（AI 限流） | 文字/以图搜图（可带 `targetType`）或 `itemId` 帖子立即匹配 |
| `POST /api/ai/verify` | — | 旧入口已废弃，固定 `409 claim_flow_required` |
| `POST /api/agent` | 会话（AI 限流） | 小智多轮对话 `chat/collect/search/reset`，维护监控任务与图片草稿 |
| `GET /api/agent?task=` | 会话（独立轮询限流） | 读取当前会话任务及后续推送 `updates` |
| `GET /api/claims?itemId=` | 会话 + `loser` | 查询该招领物品认领进度（`contactInfo` 仅 approved/resolved 返回） |
| `POST /api/claims` | 会话 + `loser` | 按 `action`：`start`（出题）/`answer`/`manual`（人工复核）/`note`（交接留言 1 条）/`received`（确认收到） |
| `PATCH /api/claims/[id]` | 会话 + `finder` | `action`：`approve`/`reject` 人工复核裁决；`handed` 确认交接（双方齐则 `resolved`，积分 +10 幂等入 `point_ledger`） |
| `GET /api/me` | 会话 | 按 `x-demo-role` 返回 `posts/myClaims/reviews/notifications/points` |
| `GET /api/stats` | 无 | 公开统计（寻回率、匹配耗时、地点/类别分布） |
| `GET /api/admin/diagnostics` | 会话 + `admin` | 存储引擎信息、表行数、后台任务队列、指标、最近 12 条脱敏审计 |
| `POST /api/admin/reset` | 会话 + `admin` + 有效 token | 恢复 18 条种子数据并秒级恢复缓存向量 |
| `GET /uploads/[...path]` | 无 | 读取已落盘图片（路径穿越防护、`immutable` 长期缓存，非 `/api` 前缀） |

## 5. 实现要点提醒

- 认领核验为混合方案 A：最多 3 题（典型 2 道 4 选 1 + 1 道开放细节题），答对 ≥ 2 题解锁联系方式；可判题不足或失败满 3 次转人工复核，由拾主在 `/me` 裁决。`contactInfo` 绝不传给模型或出现在公开响应/日志；隐藏线索仅存服务端，核验出题/评分时按最小必要传给智谱并做数据隔离；小智对话上下文不含隐藏线索与参考答案。
- 匹配核心参数（校准公式、`0.55/0.15/0.15/0.15` 权重、阈值 52、品类冲突限幅）为已验收逻辑，改动前先读 `docs/handoff-rules.md` 铁律 2。
- 追踪/审计/幂等/异步补偿代码在 `src/lib/domain/*`；公共 HTTP 辅助在 `src/app/api/_*.ts`。
