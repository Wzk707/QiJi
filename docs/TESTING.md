# 测试交接文档（docs/TESTING.md）

> 适用仓库：`D:\codes\ZhiXunXiaoYvan`（分支 `wzk`，Next.js 16 + React 19 + Vitest 5 + Playwright 1.66）。
> 原则：测试不依赖真实 API Key、不污染 `data/` 正式数据；仅 `eval:ai --live` 会调用真实百炼接口。

## 1. 测试体系总览

| 层次 | 工具 / 脚本 | 职责 |
| :--- | :--- | :--- |
| 功能单测 | Vitest（`tests/unit`） | 纯函数与领域逻辑：校验、白名单、停放区统计、治理月报、AI 特征/向量、重复工单、操作者哈希 |
| 组件测试 | Vitest + Testing Library + jsdom（`tests/ui`） | 客户端组件交互（视角切换菜单的点击/键盘/外部点击） |
| UI E2E | Playwright（`tests/e2e`） | 真实浏览器验证核心页面、视角切换、僵尸车清理、移动端导航与 320px 防横向溢出 |
| API 冒烟 | `scripts/smoke-api.mjs`（`test:api`） | 启动 `next start`（演示 3096 / 正式 3095），回归治理接口、权限、隐私、工单/巡查/迁移闭环与无 Key 降级 |
| 企业级自测 | `scripts/test-enterprise.mjs`（`test:enterprise`） | SQLite WAL、并发幂等、租约 Fencing、Outbox、后台任务恢复、迁移深校验、热备恢复、多进程并发 |
| 检索评估 | `scripts/eval-ai-matching.ts`（`eval:ai`） | 12 条检索用例离线评估（Recall/MRR/负样本过滤），可 `--json` 或 `--live` |
| 只读验收 | `scripts/verify-live.mjs`（`verify:live`） | 对运行站点执行 16 项只读 GET 检查（健康、公告、列表、统计、停放区、僵尸车、页面、`/publish` 重定向） |
| 上线自检 | `scripts/deploy-check.mjs`（`check:deploy`） | 检查 Node 版本、`.env.local`、双 Key 配置、数据目录可写、SQLite 完整性与演示向量覆盖 |
| 演示演练 | `scripts/rehearse.ts`（`demo:rehearse`） | 在临时 SQLite 生成演练迁移公告/僵尸车/违停数据，并启动 127.0.0.1:3399 演示服务 |

## 2. 命令清单与依赖

| 命令 | 用途 | 需先 `npm run build` | 数据隔离 / 临时库 | 真实 API Key |
| :--- | :--- | :--- | :--- | :--- |
| `npm test` | 运行全部 Vitest（`tests/unit` + `tests/ui`） | 否 | 纯内存/纯函数，无落盘 | 否 |
| `npm run test:functional` | 仅 `tests/unit` | 否 | 同上 | 否 |
| `npm run test:components` | 仅 `tests/ui` | 否 | jsdom 内存 | 否 |
| `npm run test:watch` | Vitest 监听模式 | 否 | 同上 | 否 |
| `npm run test:ui` | 清理 E2E 数据后运行 Playwright（先 `scripts/clean-e2e-data.mjs`） | 否（自动起 dev server） | `data/test-e2e.sqlite` + `data/test-e2e.json` | 否（显式置空 Key/Token） |
| `npm run test:all` | 依次执行 `npm test` 与 `npm run test:ui` | 否 | 同上 | 否 |
| `npm run test:api` | 执行 `scripts/smoke-api.mjs` | **是** | `os.tmpdir()` 下 `qiji-smoke-*`，自动删除 | 否（清空 Key） |
| `npm run test:enterprise` | 执行 `scripts/test-enterprise.mjs` | **是** | `os.tmpdir()` 下 `zhixun-enterprise-*`，自动删除 | 否（清空 Key） |
| `npm run eval:ai` | 离线检索评估；支持 `--json`、`--live` | 否 | 默认删除 `DASHSCOPE_API_KEY`，零外网调用；可选读取 `data/seed-embeddings.json` | 默认否；`--live` 需 `DASHSCOPE_API_KEY` |
| `npm run verify:live -- <根地址>` | 只读验收（GET、不带 Cookie、不调模型）；默认 `http://127.0.0.1:3000` | 需目标服务已构建并运行 | 只读，不写数据 | 否 |
| `npm run check:deploy` | 上线前环境自检 | 否 | 只探测数据目录与数据库 | 不调用模型，但要求 `.env.local` 中双 Key 已配置 |
| `npm run demo:rehearse` | 启动演练演示服务（127.0.0.1:3399） | **是** | `os.tmpdir()` 下 `ptu-rehearsal-*` 临时 SQLite | 否（清空 Key/Token） |

补充：
- `eval:ai` 达标线：`Recall@1 >= 0.85` 且负样本过滤率 `= 1`，否则退出码非 0。
- `test:api` / `test:enterprise` 通过 `next start` 运行生产构建产物，修改 `src/` 后必须先重新 `build`。
- `.gitignore` 已忽略 `/data/`、`data/*.sqlite*`、`/test-results/`、`/playwright-report/`、`/coverage/`，测试产物不会入库。

## 3. Playwright 配置说明（`playwright.config.ts`）

- **端口与地址**：`http://127.0.0.1:3100`；`webServer` 自动执行 `npm run dev -- --port 3100 --hostname 127.0.0.1`，`reuseExistingServer: false`，启动超时 120s。
- **隔离环境**：`CAMPUS_DEMO_MODE=true`，`CAMPUS_ADMIN_TOKEN=""`、`CAMPUS_RESET_TOKEN=""`，`CAMPUS_STORAGE_ENGINE=sqlite`，`CAMPUS_SQLITE_FILE=data/test-e2e.sqlite`，`CAMPUS_DATA_FILE=data/test-e2e.json`，`ZHIPU_API_KEY=""`、`DASHSCOPE_API_KEY=""`。
- **数据清理**：`test:ui` 先执行 `scripts/clean-e2e-data.mjs`，删除 `data/test-e2e.sqlite`、`-wal`、`-shm` 与 `data/test-e2e.json`。本次运行内测试共享该种子库且串行执行（`workers: 1`、`fullyParallel: false`）。
- **超时与重试**：单测 30s、断言 8s；CI 下 `retries: 1`，本地 0；失败保留 trace、仅失败截图；reporter 为 `list`；唯一 project `edge-desktop`（`devices["Desktop Edge"]`）。
- **浏览器选择**：Windows 默认 `channel: "msedge"`；其他平台 `PW_CHANNEL` 未设置时使用 Playwright 自带 Chromium，需先 `npx playwright install chromium`；也可用 `PW_CHANNEL=msedge` / `PW_CHANNEL=chrome` 指定本机浏览器。
- **已知注意事项**：运行 `npm run test:ui` 前必须停掉本机正在运行的 `npm run dev`。Next 16 dev 会持有 `.next/dev` 开发锁，导致 Playwright 再启动的第二个 dev server 无法启动（且 `reuseExistingServer` 为 `false`，不会复用 3000 端口服务）。若 3100 被占用也需先释放。
- `test:ui` 启动的是 `next dev`，不需要先 `build`，但使用 `build` 前的 `.next` 目录时若曾中断构建，建议先清理/重建 `.next` 排除缓存干扰。

## 4. 现有测试覆盖清单

### tests/unit（8 个文件）
- `validation.test.ts`：`requiredString`/`optionalString` 去空白与长度/类型校验；`choice` 枚举；`readObject` 超限 413 与数组/非法 JSON 400；`imageDataUrl` Base64 与魔数；`publicImage` 仅放行 HTTPS、站内路径、Data URL，拒绝 `javascript:`/HTTP/协议相对/相对路径。
- `public-item.test.ts`：`publicItem` 白名单剥离 `secretHint`/`privatePlace`/`privateTime`/`contactInfo`；标题/描述泄露私密线索时替换为类别占位；寻车帖保留展示字段；`privateClues`/`containsPrivateClue` 检测。
- `parking-zones.test.ts`：停放区只统计真实违停记录（分地点计数、`availableSharedCount: 0`、`openReportsCount: 0`）；`maskFrameNumber` 仅保留后四位并处理短车架号。
- `governance-report.test.ts`：月度新增/结案/结案率与文案；未结工单按创建时间升序排序并识别超过 24 小时逾期；按关联车辆聚合重复违停、按地点统计热点；上月切换与空数据占位 `—`。
- `features.test.ts`：`itemKind` 品牌/车型别名识别且优先最长别名；`itemColor` 取最早出现的颜色词。
- `embedding.test.ts`：768 维非全零数值向量校验；同模态/跨模态 `calibratedScore`；`cosine`；`itemEmbeddingText` 截断 1000 字符；内容指纹为稳定 SHA-256 且对图片/描述变化敏感。
- `duplicate-report.test.ts`：同地点同类型 10 分钟内待处理工单判疑似重复及原因文案；同照片提示；时间/地点/类型/状态/`separateIds`/自身不判重复。
- `actor-key.test.ts`：`sessionActorKey` 输出稳定 32 位十六进制且不等于原 Cookie；`migrateLegacySessionId`/`migrateLegacyActorId` 幂等迁移旧 64 位会话 ID。

### tests/ui（1 个文件）
- `role-switcher.test.tsx`（jsdom，mock `next/navigation` 与 `next/link`）：点击展开 listbox 及 ARIA/默认选中/焦点；选择管理员后回调与受控文案更新；方向键切换、Enter 确认、Esc 关闭并归还焦点；点击菜单外关闭。

### tests/e2e/app.spec.ts（7 个用例，串行）
1. 学生首页：标题含「骑迹」、顶栏与视角切换、无重复 H1「骑行服务」、车辆登记/扫码挪车/违停上报/僵尸车上报入口。
2. 顶栏自定义下拉框切换学生/管理员：选项数量、`aria-selected`、管理员标题「治理工作台」、toast、导航「治理」「管理台」、切回学生。
3. 学生可进入 `/bikes` 标签与违停表单展开、`/moves` 空状态与挪车提醒链接、`/agent` 小智标题与输入框。
4. 管理员视角进入 `/manage?view=fleet` 搜索/登记车辆、`/manage?view=report` 治理月报、`/bikes` 停放治理/僵尸车标签、`/moves` 发布公告。
5. **管理员上报僵尸车已清理并持久化为 cleared**：`/bikes?tab=zombies` 点击「上报已清理」→ 确认弹窗含「已清理归档」→ 状态提示「已上报清理」→ 列表仍 3 条且最后一项为「已清理归档 · 酒红色折叠单车」（印证已清理记录排在末尾的排序规则）→ 请求 `/api/zombies?scope=admin` 校验 `demo-zombie-03.stage === "cleared"`。
6. 移动端 390×844：顶栏切换与底部悬浮岛可见、桌面导航隐藏、点击底部「上报」跳转 `/bikes` 并显示标签。
7. **320px 防横向溢出**：在 `/`、`/bikes`、`/moves`、`/agent`、`/archive`、`/me` 检查 `scrollWidth <= clientWidth`、悬浮岛与 `#demo-role` 可见且左右边界不超出视口。

## 5. 新增测试约定

- **功能测试**：放 `tests/unit/<feature>.test.ts`，用 `@/` 别名导入 `src` 下模块；保持 `environment: "node"`，优先纯函数、不写盘、不发起外网请求。
  - 示例路径：`tests/unit/zombie-stage.test.ts`、`tests/unit/relocation-search.test.ts`。
- **组件测试**：放 `tests/ui/<component>.test.tsx`，首行写 `// @vitest-environment jsdom`，引入 `@testing-library/jest-dom/vitest`、`@testing-library/react`、`userEvent`；按需 `vi.mock("next/navigation")` / `vi.mock("next/link")`，`afterEach(cleanup)`。
  - 示例路径：`tests/ui/confirm-dialog.test.tsx`。
- **UI E2E**：放 `tests/e2e/<flow>.spec.ts`，从 `@playwright/test` 导入 `test/expect/type Page`；复用 `app.spec.ts` 中的 `switchRole(page, "管理员视角")` 方式切角色；管理员 API 校验可带 `x-demo-role: admin`；选择器优先 `getByRole`/`getByLabel`/稳定 `id`，避免依赖易变样式；新增会改数据的用例需考虑单库串行顺序，勿影响后续用例的初始断言。
  - 示例路径：`tests/e2e/relocation-publish.spec.ts`。
- **脚本级回归**：接口/权限/隐私红线追加到 `scripts/smoke-api.mjs`；SQLite WAL、幂等、租约、迁移、备份等追加到 `scripts/test-enterprise.mjs`。新增断言需自带 `[PASS 编号]` 日志或明确报错信息。
- **新增检索样例**：在 `scripts/eval-ai-matching.ts` 的 `CASES` 中补正/负样本，并确保达到默认达标线。

## 6. 交接检查清单（推荐顺序）

1. 确认没有本地 `npm run dev` 占用（跑 E2E 前必须停止）。
2. `npm run typecheck`
3. `npm run lint`
4. `npm test`（或按需 `npm run test:functional` / `npm run test:components`）
5. `npm run test:ui`（Windows 确保已安装 Edge；其他平台先装 Chromium 或设 `PW_CHANNEL`）
6. `npm run build`
7. `npm run test:api`
8. `npm run test:enterprise`
9. `npm run eval:ai`（离线；如显式验证真实检索可加 `--live`，需 `DASHSCOPE_API_KEY`）
10. 部署/上线前：`npm run check:deploy`（需存在并配置好的 `.env.local`）
11. 发布后只读验收：`npm run verify:live -- https://zx.xcxcl.top`
12. 如需演示彩排（需先 `build`）：`npm run demo:rehearse`（访问 `http://127.0.0.1:3399`，用完 Ctrl+C 停止）
