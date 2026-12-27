# 骑迹 · PTU 校园自行车管理平台 — 下一会话交接手册

> **最后更新**：2026-12-27  
> **当前分支**：`wzk`（跟踪 `origin/wzk`，远端仓库 `https://github.com/Wzk707/QiJi.git`）  
> **先读顺序**：本文件 → [AGENTS.md](../AGENTS.md) → [docs/TESTING.md](TESTING.md) → [docs/UI_GUIDELINES.md](UI_GUIDELINES.md) → [docs/ARCHITECTURE.md](ARCHITECTURE.md) → [docs/API.md](API.md) → [docs/DEPLOYMENT.md](DEPLOYMENT.md)

## 0. 30 秒快速上手

- **项目**：骑迹（PTU 校园自行车管理平台），Next.js 16 App Router + React 19 + TypeScript + Tailwind CSS v4，当前为深色青蓝主题（背景 `#17161E`，强调 `#CCF1F9`，危险数字 `#FF5A5F`）。
- **安装与启动**：`npm ci` → `npm run dev` → `http://localhost:3000`。
- **本机运行态**：`.env.local` 已存在（**严禁打印、提交或泄露**）；当前本地使用 SQLite（`CAMPUS_STORAGE_ENGINE=sqlite`，`data/campus.sqlite`）；当前未配置 `ZHIPU_API_KEY` / `DASHSCOPE_API_KEY`，`/api/health` 会显示 `zhipuConfigured:false`、`dashscopeConfigured:false`，AI 功能走本地降级。
- **开发验证最短命令**：`npm run typecheck` → `npm run lint` → `npm test` →（先停掉 `npm run dev`）`npm run test:ui` → `npm run build` → `npm run test:api` → `npm run test:enterprise`。
- **先看工作区**：交接时工作区可能包含尚未提交的改动（见 `git status`）；下一会话开始前先确认当前分支、未提交文件与远端同步状态，不要覆盖用户正在进行的修改。

## 1. 产品定位与核心业务闭环

全站统一为「学生视角 / 管理员视角」，由顶栏右上角自定义下拉框切换（`sessionStorage` 键 `campus:demo-role`）：

1. **车辆电子档案与扫码挪车**：学生登记车辆（`/archive`）生成专属二维码 `/bikes/[id]`；扫码公开页只显示外观与挪车入口，绝不暴露完整车架号、联系方式；车主确认「我已挪走」后一对一关闭关联 `notified` 违停工单。
2. **违停治理**：`/bikes` 随手拍上报（类型/地点/照片/说明）→ 管理员核实并绑定登记车辆后通知挪车（`pending → notified → resolved`）→ 车主确认或管理员结案；支持疑似重复工单合并/分别处理，以及 `/manage?view=patrol` 巡查领取与反馈。
3. **僵尸车四阶段清理**：`reported → public_notice → impounded → cleared`，严格单向、不可跳级或回退；公示 7 天，提前暂存必须填写原因并留档；管理端 `impounded` 按钮为「上报已清理」，确认后写入数据库 `stage: "cleared"`；列表未清理在前、已清理归档排在最后。
4. **迁移公告与查找**：`/moves` 管理员按批次发布迁移前后照片与去向（`/moves?new=1`），学生按地点/日期/暂存点或上传照片查找（`/moves?photo=1`）；公告可更正/结束/撤回，详情 `/moves/[id]`。
5. **小智服务助手**：`/agent`（`/find` 复用）当前调用 `/api/agent/service`，规则优先，规则未命中时才用智谱模型从白名单工具中选意图；返回文本与列表由本地业务逻辑生成。`/api/agent` 多轮 AI 接口存在但没有当前页面调用。
6. **管理工作台 / 看板 / 月报**：`/manage` 三视图 `patrol|fleet|report`；`/stats` 核心治理指标（`campus-metric`，零样本显示 `—`）；治理月报支持浏览器直出 A4 PDF 与微信页内预览；`/me` 为个人汇总或管理员系统状态/诊断。

## 2. 本轮会话完成的功能与文档

- **文档**：重写开源风格 `README.md`；新增本文件、`docs/ARCHITECTURE.md`、`docs/API.md`、`docs/DEPLOYMENT.md`、`docs/TESTING.md`、`docs/UI_GUIDELINES.md`、`docs/README.md`；重写 `BACKEND_HANDOFF.md`；更新 `AGENTS.md` 与 README 链接。
- **遗留清理**：删除旧项目无引用组件/接口与样式；`api-client.ts`、`types/api.ts`、`types/claim.ts`、`discovery.ts` 清理旧导出；旧文档仅作为 legacy 保留，不再作为当前依据。
- **测试体系**：接入 Vitest（功能/组件）与 Playwright（真实浏览器 UI），新增 `tests/unit`、`tests/ui`、`tests/e2e` 与 npm 测试脚本，并同步 README / `docs/TESTING.md`。
- **UI / 交互**：深色 `#17161E` + `#CCF1F9` 配色；顶部栏全局视角切换与自定义下拉菜单；移动端毛玻璃悬浮岛底部导航与滑动指示胶囊；页面标题层级与移动端适配；精简掉学生端「骑行服务」「校园上报」标题、多余说明与顶部 `PTU ·` 小标签；档案页二维码/查迁移与登记车辆统一按钮；管理员首页移除「已登记车辆」列，待处理违停数字保持亮红；僵尸车排序与「上报已清理」；全站原生 `window.confirm` / `window.prompt` 替换为自定义 `ConfirmDialog`。
- **注意**：若 `git status` 显示上述改动尚未提交，请先向用户确认后再提交或继续开发；提交前遵守 [AGENTS.md](../AGENTS.md) 门禁。

## 3. 目录地图

```text
src/app/                 页面与 API Route Handlers（App Router）
  page.tsx               首页（HomeWorkbench 数据装配）
  archive/ bikes/ bikes/[id]/ moves/ moves/[id]/ agent/ find/
  manage/ stats/ me/ publish/(重定向) items/[id]/(重定向)
  api/                   26 个 route.ts + _http/_session/_validation/_rate-limit/_items helpers
src/components/          业务组件（demo-shell、home-workbench、bikes-hub、bike-archive-hub、
                         service-assistant、operations-desk、my-campus、moves、
                         confirm-dialog、bike-scanner、bike-qr-code、...）
src/lib/
  db/                    store/sqlite-engine/migrations/seed/public-*/item-*/ai 相关
  domain/                idempotency、jobs（Outbox）、audit、telemetry、actor-key、staff-label
  ai/                    provider（智谱）、analyze、embedding、discovery、
                         agent-dialogue/tasks/safety、features
  *.ts                   api-client、campus-dashboard、governance-report、
                         parking-zones、monthly-pdf、item-photo
src/types/               api、bike、relocation、operations、service、agent、claim(旧兼容)
tests/                   unit/、ui/、e2e/
scripts/                 smoke-api、test-enterprise、eval-ai-matching、verify-live、
                         deploy-check、db-backup、migrate-json-to-sqlite、rehearse、...
docs/                    当前交接文档 + legacy 旧项目文档（见 docs/README.md）
public/                  Qiji 图片资源（旧项目图片仍在，当前未被引用）
data/                    .gitignore 忽略；本地 SQLite/JSON 运行数据，勿提交
```

## 4. 关键文件速查

| 关注点 | 文件 |
| :--- | :--- |
| 全局主题、排版、按钮/面板/导航/弹窗样式 | `src/app/globals.css`（Token 在顶部 `@theme`） |
| 顶栏视角切换、桌面导航、移动悬浮岛 | `src/components/demo-shell.tsx` |
| 自定义确认弹窗 | `src/components/confirm-dialog.tsx` |
| 首页双视角 | `src/components/home-workbench.tsx` + `src/app/page.tsx` |
| 违停/僵尸车/停放区 | `src/components/bikes-hub.tsx` + `src/app/api/violations/*`、`src/app/api/zombies/*` |
| 车辆档案/二维码/挪车 | `src/components/bike-archive-hub.tsx` + `src/app/api/bikes/*` |
| 迁移公告 | `src/components/moves.tsx` + `src/app/api/relocations/*` |
| 管理与月报 | `src/components/operations-desk.tsx` + `src/app/manage/page.tsx` |
| 小智服务助手 | `src/components/service-assistant.tsx` + `src/app/api/agent/service/route.ts` |
| 数据层 | `src/lib/db/store.ts`、`sqlite-engine.ts`、`migrations.ts`、`seed.ts` |
| AI 接入 | `src/lib/ai/provider.ts`（智谱）、`embedding.ts`（百炼向量）、`agent-dialogue.ts` |
| 测试配置 | `vitest.config.mts`、`playwright.config.ts`、`tests/*` |
| 工程与部署 | `package.json`、`.env.example`、`scripts/*` |

## 5. 业务与安全红线（详见 AGENTS.md）

- 网页文案统一用 `PTU`，禁止学校全称；禁止残留旧项目词：`失物招领 / 寻物 / 拾主 / 智寻校园 / 交接码 / 模拟数据 / 电动车 / 电单车`。
- 密钥只放 `.env.local` 或服务器环境，绝不加 `NEXT_PUBLIC_`、绝不写入 Git/日志/报告；`ZHIPU_API_KEY`、`DASHSCOPE_API_KEY`、`CAMPUS_ADMIN_TOKEN`、`CAMPUS_RESET_TOKEN` 仅服务端读取。
- 公开接口字段白名单：绝不能在公开响应出现 `frameNumber`、`contactInfo`、`secretHint`、`privatePlace`、`privateTime`、`reporterId`、`ownerId`、`embedding`、`photoVector`、`sceneVector`、`vectors`、`earlyTransfer` 等。
- 正式模式 `CAMPUS_DEMO_MODE=false` 时管理员操作必须携带服务端令牌（SHA-256 + `timingSafeEqual`）；`/api/admin/reset` 始终需要管理员凭据。
- 业务完整性：违停工单 `pending → notified → resolved`；僵尸车 `reported → public_notice → impounded → cleared` 不可跳级回退，提前暂存必填原因留档；车辆档案不截断，车架号唯一性防并发重复。
- 禁止重新引入 `window.confirm` / `window.prompt` / `window.alert`；禁止给 `.app-header` 添加 `backdrop-filter` / `transform` / `filter`（会破坏底部 fixed 悬浮岛定位）。

## 6. 数据与 AI 现状

- **存储**：`src/lib/db/store.ts` 双引擎：`CAMPUS_STORAGE_ENGINE=json` 强制 JSON；`sqlite`（或 `CAMPUS_SQLITE_FILE` / `.sqlite` 后缀路径）启用 SQLite WAL；需要 Node `node:sqlite`（推荐 Node 24.x）。当前本地配置为 SQLite，`data/campus.sqlite` 是活动库；`data/campus.json` 与 `.bak` 是历史/兼容数据。Schema 当前版本 **12**，共 **16 张表**（含 `bikes`、`parking_violations`、`zombie_bikes`、`relocations`、`items`、`claims` 兼容表、`idempotency_keys`、`background_jobs`、`audit_logs` 等）。
- **健康接口**：`/api/health` 的 `storageMode` 只区分 `file | memory`；`/api/admin/diagnostics` 才有 `storage.engine/schemaVersion/journalMode`。`itemsCount` 等字段统计的是 `items` 集合，不代表 `bikes` 数量。
- **AI 真实状态**：见第 1 节与 [ARCHITECTURE.md](ARCHITECTURE.md) 的 AI 章节。当前本地没有 Key，所有 AI 都降级；即使配置 `ZHIPU_API_KEY`，当前 `/agent` 也只在规则不命中时让模型选工具名，不会自由生成最终业务回答。若要接入真正自由对话，需改造 `/api/agent/service` 或把 `/agent` 接到 `/api/agent` 链路并重新设计安全边界。
- **离线降级**：无 Key 时违停/僵尸车/车辆/公告/报告等核心流程全部可用；向量检索退回标签/规则/完全相同照片匹配；启动日志不应报错到无法使用。

## 7. 测试与质量门禁

完整说明见 [docs/TESTING.md](TESTING.md)，最短清单：

```bash
npm run typecheck
npm run lint
npm test                 # Vitest：tests/unit + tests/ui
# 先停止本机 npm run dev（Next 16 dev 锁会使第二个 dev server 启动失败）
npm run test:ui          # Playwright：3100 端口 + data/test-e2e.sqlite 隔离库
npm run build
npm run test:api         # 需先 build，临时 SQLite，无真实 Key
npm run test:enterprise  # 需先 build
npm run eval:ai
```

- Playwright 在 Windows 默认用系统 Edge（`channel: msedge`）；非 Windows 设 `PW_CHANNEL` 或先 `npx playwright install chromium`。
- 直接跑 `npm run test:ui` 前如 `npm run dev` 正在运行，先停止 3000 端口进程；测试脚本自身会自动清理并创建 `data/test-e2e.sqlite`。
- `test:api` / `test:enterprise` 运行生产构建产物，修改源码后需重新 `build`；`verify:live` 为只读验收，需目标站点已启动。

## 8. 文档地图与旧文档说明

- **当前有效文档**（见 [docs/README.md](README.md)）：
  - `README.md`：开源项目主页、功能、技术栈、脚本、部署概览。
  - `AGENTS.md`：协作规范、业务红线、工程门禁（修改代码前必读）。
  - `docs/HANDOFF.md`（本文件）：下一会话交接入口。
  - `docs/ARCHITECTURE.md`：架构、数据层、状态机、AI、目录与模块职责。
  - `docs/API.md`：当前 API 分组、鉴权与错误约定（替代旧 `docs/api-contract.md`）。
  - `docs/DEPLOYMENT.md`：部署、环境、进程守护、备份恢复与上线验收。
  - `docs/TESTING.md`：测试体系、命令、配置、覆盖与新增测试约定。
  - `docs/UI_GUIDELINES.md`：当前深色主题 Token、组件、页面与移动端规范。
  - `BACKEND_HANDOFF.md`：后端接口/存储/鉴权/脚本速查（重写版）。
- **Legacy 旧项目文档**（位于 `docs/` 根下，仍保留但内容属于上一代项目，**不要作为当前实现依据**）：`docs/api-contract.md`、`docs/handoff-architecture.md`、`docs/handoff-rules.md`、`docs/需求文档.md`、`docs/开发与接口文档.md`、`docs/企业级架构设计与改造方案.md`、`docs/改造报告与答辩技术亮点.md`、`docs/演示动线与团队分工.md`、`docs/阿里云部署与更新指南.md`、`docs/claude-*.md`。详见 [docs/README.md](README.md)。

## 9. 已知技术债与下一步建议（按优先级）

1. **小智 AI 真正落地**：当前 `/agent` 页面为非自由生成的规则+工具路由；若需要“真 AI 对话”，需决定是增强 `/api/agent/service` 的回复生成（保留工具白名单、数据过滤、防注入），还是把 `/agent` 切到 `/api/agent` 多轮链路并补齐 UI 的澄清/建档/匹配能力；同时在 `.env.local` 配置 `ZHIPU_API_KEY` 后用 `/api/health` 验证。
2. **旧接口兼容边界**：`/api/claims` 与 `/api/claims/[id]` 为 410 历史兼容；其中 `[id]` 路由只导出 `PATCH`，实际 `GET` 可能返回 405，README 描述“统一 410”待校正；`/api/items`、`/api/items/[id]` 仍被 `verify:live`、`eval:ai`、`seed.ts`、迁移校验依赖，不能直接删除。`/api/agent`、`/api/ai/analyze-image`、`/api/ai/match` 当前 UI 无调用，属于保留/待接回能力。
3. **旧数据/类型兼容**：`src/types/claim.ts`、`store.ts` 根结构 `items + claims`、`seed.ts` 的 `seedItems()` 仍承担旧兼容与演示数据，清理前必须同步迁移/验收脚本和测试。
4. **正式模式前端角色暴露风险**：学生/管理员 UI 主要由客户端 `sessionStorage` + API 鉴权控制；正式模式下若客户端残留 admin，可能先渲染管理 UI 再收到 403，需实测并考虑服务端驱动角色或前端凭据门禁。
5. **遗留资源与旧标识**：`package.json` 的 `name` 仍为 `zhixun-campus`；旧 `docs/claude-*.md` 与旧项目文档仍在仓库；`public/images` 旧图片未被当前代码引用；内部少量旧兼容字符串（如旧 schema CHECK、安全拦截词）保留时需注意命名合规不影响公开页面。
6. **测试/开发体验**：`test:ui` 与本地 dev server 的 Next 16 dev 锁冲突，目前靠“先停 dev”规避；可考虑改造 Playwright webServer 或脚本自动检测端口占用。
7. **进一步 UI/体验**：当前全站已统一深色极简与悬浮岛，可继续补充空状态插图/骨架屏统一、车辆注销二次确认接入 `ConfirmDialog`、管理端月报打印样式在真实打印机上的验证，以及 320px 之外更多页面（`/manage`、`/stats`）的窄屏回归。

## 10. 交接前最后检查

- [ ] `git status` / `git branch -vv`：确认分支 `wzk`，不要把 `.env.local`、`data/`、`test-results/` 提交进去。
- [ ] `npm run typecheck`、`npm run lint` 通过。
- [ ] `npm test`（Vitest 31+ 用例）通过；先停止本地 dev 后 `npm run test:ui`（Playwright 7 用例）通过。
- [ ] `npm run build` 通过；`npm run test:api`、`npm run test:enterprise` 通过（如涉及数据/接口改动）。
- [ ] 浏览器快速走查：`/` 学生/管理员切换、`/archive`、`/bikes?tab=zombies` 上报已清理+排序、`/moves`、`/agent`、`/manage`、`/stats`、`/me`，以及 390px/320px 移动端无横向溢出。
- [ ] 若修改了公开接口/安全边界，更新 `AGENTS.md` 与本文件/[ARCHITECTURE.md](ARCHITECTURE.md)/[API.md](API.md)。
