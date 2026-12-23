# 智寻校园 · 下一会话交接入口（HANDOFF）

> **文档状态**：最后核对 2026-12-24 ｜ HEAD `77995e4`（分支 `wzk`）｜ 工作区状态以 `git status` 为准（本轮文档优化尚未提交）。
> 定位：新会话 5 分钟看懂现状并知道去哪改；规范总纲见 `AGENTS.md`，铁律见 `docs/handoff-rules.md`。

## 1. 一句话定位与当前阶段

- **项目**：智寻校园——莆田学院校园失物招领服务平台，Next.js 16 + React 19 + TypeScript + Tailwind v4，AI 识图/小智（智谱 GLM）+ 跨模态向量匹配（百炼 768 维），双引擎存储（SQLite WAL / JSON）。
- **当前阶段**：竞赛交付截止 **2026-12-27**（源码包 + 5 分钟演示视频 + 说明文档 + 阿里云公网 URL）；**2026-12-25 是 Spring Boot 重构验收底线**，不达标则按 `docs/handoff-rules.md` 回退旧版稳定分支（`main`）兜底。
- **重构分支**：`refactor/springboot-separation` 的实际进度**以 `git branch -a` / `git log` 实际分支为准，需核实**；核对时本地该分支停在基线提交 `b20eb2f`，未见 Spring Boot 工程目录。当前工作分支为 `wzk`，远端 `origin/main`、`origin/cl`、`origin/wzk` 各自领先，开工前先确认该在哪个分支提交。

## 2. 最近三次提交速览

| 提交 | 变化要点 |
| :--- | :--- |
| `77995e4` | 上传图片改用 `sharp` 重编码为 WebP 落盘到数据目录 `uploads/`，数据库只存 `/uploads/...`；新增 `/uploads/[...path]` 缓存读取路由；删除帖子清理未引用图片；`db:backup` 同步备份 uploads；新增 `images:migrate`；发布接口独立限流（20/分·会话、60/分·IP）。 |
| `a08fc56` | SQLite 并发写 WAL 切换加有界重试、不再把锁竞争静默降级为内存；`updateDatabase` 改为行级 diff 写回；`GET /api/items` 新增可选 `limit`(1–100)/`cursor` 游标分页（不传保持全量）；首页首屏 24 条 + 加载更多；`/me` 轮询放宽到 15s；导航滑动指示块与若干 UI 精简。 |
| `ff5d810` | 发布页改为入口先选“丢了/捡到”，标签必填可增删（≤8），类别自动推断，联系方式可从“我的→个人信息”（localStorage）带入；新增独立 `/search` 结果页与关键词降级；小智去掉手动意图切换；新增 `profile.ts`、`search-transfer.ts`、`profile-panel.tsx`、`plaza-notices.tsx`。 |

## 3. 5 分钟启动与门禁

```bash
npm ci                 # 安装依赖（Node >= 20.9，推荐 24.x）
cp .env.example .env.local   # 可选：不配任何 Key 也能完整启动并离线降级演示
npm run dev            # http://localhost:3000
npm run build && npm run start

# 提交前必过门禁
npm run typecheck && npm run lint && npm run build
npm run test:api && npm run test:enterprise
npm run eval:ai && npm run check:deploy
```

- **无 Key 行为**：`ZHIPU_API_KEY` 缺失时识图/小智/核验走本地规则并返回 `usedMock: true`；`DASHSCOPE_API_KEY` 缺失时向量匹配降级为标签/关键词匹配，不报 500。
- **门禁注意**：`eval:ai` 默认强制离线（不调外部 API，加 `--live` 才联网）；`check:deploy` 会把 `.env.local` 中两个 Key 为空、向量覆盖不足判为“待处理”并非零退出，属预期的上线前自检；`test:api` / `test:enterprise` 自带隔离临时数据与空 Key，不依赖本机配置。
- 其他脚本：`db:migrate`（JSON→SQLite）、`db:backup`（热备/恢复，含 uploads）、`embedding:backfill`、`images:migrate`、`verify:live -- <URL>`、`package:source`。完整说明见 `scripts/*` 与 `docs/阿里云部署与更新指南.md`。

## 4. 页面与代码地图

| 页面 | 文件 |
| :--- | :--- |
| `/` 广场首页 | `src/app/page.tsx` + `components/campus-board.tsx` |
| `/search` 搜索结果 | `src/app/search/page.tsx` + `components/campus-search.tsx` |
| `/agent` 小智对话 | `src/app/agent/page.tsx` + `components/campus-agent.tsx` |
| `/publish` 发布 | `src/app/publish/page.tsx` + `components/publish-item.tsx` |
| `/items/[id]` 详情与认领 | `src/app/items/[id]/page.tsx` + `item-detail.tsx` / `item-claim.tsx` |
| `/items/[id]/matches` 立即匹配 | `src/app/items/[id]/matches/page.tsx` + `published-matches.tsx` |
| `/me` 我的（三视角） | `src/app/me/page.tsx` + `components/my-campus.tsx` |
| `/stats` 数据看板 | `src/app/stats/page.tsx` + `lib/campus-dashboard.ts` |

- **API**：`src/app/api/` 下 14 个 `route.ts`（19 个端点），另有 `src/app/uploads/[...path]/route.ts`（合计 15 文件 / 20 端点）；公共辅助 `_http.ts` / `_session.ts` / `_rate-limit.ts` / `_validation.ts` / `_items.ts`。逐条契约见 `docs/api-contract.md`。
- **核心 lib**：`src/lib/ai/`（`embedding.ts` 向量与校准、`discovery.ts` 加权召回、`analyze.ts` 识图、`agent-dialogue.ts`/`agent-safety.ts` 小智、`claim-verification.ts` 核验、`provider.ts`）；`src/lib/db/`（`store.ts` 双引擎、`sqlite-engine.ts`、`migrations.ts`、`claim-flow.ts`、`item-query.ts`、`seed*.ts`）；`src/lib/domain/`（`idempotency.ts`、`jobs.ts`、`audit.ts`、`telemetry.ts`）；`src/lib/storage-paths.ts` / `image-storage.ts`（uploads）；类型 `src/types/{api,agent,claim}.ts`。

## 5. 核心演示动线与高风险点

**两条闭环（严禁破坏，见 `AGENTS.md`）**
1. 寻物：`/agent` 多轮对话/发图寻物 → 匹配卡片 → `/items/[id]` 认领验证 → 解锁联系方式 → 双方确认交接（`/me`）。
2. 招领：小智/首页识别“捡到/拾到”查寻物启事 → 一键带入线索 `/publish` → `/items/[id]/matches` 立即匹配 → 通知失主 → 认领交接 → 寻物启事一键标记已找回。

**易翻车点（历史评审，来自 `docs/claude-*.md`，修复后仍作为回归重点）**
- 首屏/冷启动慢或骨架屏卡死、AI 搜索失败无降级（必须自动退回关键词搜索并提示）。
- 无关物品高匹配（雨伞 vs 笔记本）、类别冲突未过滤、分数无区分度；匹配权重/阈值不得擅改（见 `handoff-rules.md` 铁律 2）。
- 图片裂图/随机变占位、无图卡片高度不一致；本轮 uploads 落盘后要回归 `/uploads/...` 路径、备份与删除清理。
- 三视角身份不同步（管理员/拾主切发布或认领）、`/me` 拾主视角列表为空、发布后缺“立即匹配”一步。
- 小智旧会话缓存、意图误判、离开再回来匹配卡片丢失；看板口径不一致且必须标注模拟数据。
- 手机端底栏遮挡与 `.app-header` CSS 限制（见下）；界面不暴露“向量/768 维”等内部术语。

## 6. 任务 → 文档/文件路由

| 我要改… | 先读 | 主要改这些文件 |
| :--- | :--- | :--- |
| 匹配/向量/召回 | `AGENTS.md`、`docs/handoff-rules.md` 铁律 2 | `src/lib/ai/embedding.ts`、`src/lib/ai/discovery.ts`、`src/lib/ai/features.ts` |
| 接口/字段契约 | `docs/api-contract.md`、`src/types/api.ts` | `src/app/api/**`、`src/lib/api-client.ts`、`src/types/*`（改契约须同步文档） |
| 小智/识图/核验 | `docs/handoff-architecture.md` §4.2 | `src/lib/ai/{agent-*,analyze,claim-verification,provider}.ts` |
| 存储/迁移/备份 | `docs/handoff-architecture.md` §3 | `src/lib/db/*`、`src/lib/domain/*`、`scripts/{migrate-*,db-backup,backfill-*}.*` |
| 认领与交接流程 | `docs/handoff-rules.md` 铁律 3 | `src/lib/db/claim-flow.ts`、`src/app/api/claims/**`、`src/components/item-claim.tsx`、`my-campus.tsx` |
| 部署/上线/回滚 | `docs/阿里云部署与更新指南.md` | `scripts/deploy-check.mjs`、`scripts/verify-live.mjs`、systemd/反代配置 |
| 测试与门禁 | `package.json`、`AGENTS.md` §3 | `scripts/smoke-api.mjs`、`test-enterprise.mjs`、`eval-ai-matching.ts` |
| 打包交付 | `README.md`、`docs/演示动线与团队分工.md` | `scripts/package-source.mjs` |

## 7. 已知陷阱与开工检查清单

- **CSS**：`.app-header` 禁止加 `backdrop-filter`/`transform`/`filter`，否则移动端 `position: fixed` 底部导航创建包含块后漂到顶部。
- **密钥与数据**：只放 `.env.local`（服务器 `/etc/zhixun-campus.env`），禁止硬编码、提交、日志打印；`data/`、`backups/`、`*.sqlite*` 不入库；审查不要读本机 `.env.local` 或运行数据。
- **uploads**：持久化在数据文件同目录的 `uploads/`（`src/lib/storage-paths.ts`）；`db:backup` 会复制到 `backups/uploads-<时间戳>/`，恢复后需手动拷回；历史 Base64 用 `images:migrate`（先 `--dry-run`）。
- **双引擎**：`CAMPUS_STORAGE_ENGINE=json` 优先级最高（秒级回滚）；`=sqlite` / 设置 `CAMPUS_SQLITE_FILE` / `CAMPUS_DATA_FILE` 以 `.sqlite|.sqlite3|.db` 结尾则用 SQLite WAL（v3，共 10 张表 = 9 业务表 + `schema_migrations`）。SQLite 锁竞争有界重试、不再静默降级内存；无写权限或文件损坏才降级 `storageMode="memory"`（写入随进程丢失，需用 `/api/health` 核查）。多进程/多实例同写 JSON 不安全，演示保持单实例。
- **Admin 权限**：`x-demo-role: admin` 只是演示视角，不等于管理员特权；重置与管理操作还需要 `x-campus-reset-token` 匹配服务端 `CAMPUS_RESET_TOKEN`（未配置则关闭）。
- **开工清单**：① `git status` + `git branch -a` + `git log -5 --oneline` 确认分支与工作区；② 读 `AGENTS.md` 与 `docs/handoff-rules.md`；③ `npm ci` 后跑 `npm run typecheck && npm run lint`；④ 改动前确认是否影响两条演示动线与已验收匹配/核验规则；⑤ 不并发改同工作区，提交信息写清“改了什么/为什么”；⑥ 提交前跑齐第 3 节全部门禁。

## 8. 文档事实来源约定

| 文档 | 角色 |
| :--- | :--- |
| `AGENTS.md` | 团队协同与工程**规范总纲** |
| `docs/HANDOFF.md`（本文） | **交接入口**与现状速览 |
| `docs/handoff-rules.md` | 竞赛/重构**铁律**与验收底线 |
| `docs/api-contract.md` | 接口**契约**单一来源（以源码为准同步） |
| `docs/handoff-architecture.md` | 架构、数据层、AI 参数与部署细节 |
| `BACKEND_HANDOFF.md` | 后端接口与环境**速查** |
| 其余 `docs/*.md` | 索引见 `docs/README.md`（历史评审仅作回归参考，不代表当前状态） |
