# 骑迹 · PTU 校园自行车管理平台（协作规范）

> **交接入口**：[docs/HANDOFF.md](docs/HANDOFF.md)（先读）· [docs/README.md](docs/README.md)（文档索引与 legacy 文档说明）  
> **配套文档**：[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/API.md](docs/API.md) · [docs/TESTING.md](docs/TESTING.md) · [docs/UI_GUIDELINES.md](docs/UI_GUIDELINES.md) · [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) · [BACKEND_HANDOFF.md](BACKEND_HANDOFF.md)  
> **当前分支**：`wzk`（跟踪 `origin/wzk`，远端 `https://github.com/Wzk707/QiJi.git`）；旧 `docs/` 根下未列入当前索引的文档属于上代项目 legacy 资料，勿作为实现依据。

## 一、产品定位与核心主线
- **产品名称**：骑迹（PTU 校园自行车管理平台）
- **核心目标**：面向校内自行车登记、停放治理与查找，帮助学校掌握校内车辆和停放情况，缓解乱停乱放和找车难。
- **核心业务闭环**：
  1. **车辆电子身份证与扫码挪车（`/`、`/archive`、`/bikes/[id]`）**：私家自行车登记（私密 `frameNumber` 绝不公开）→ 专属二维码贴纸 → 首页真实相机/相册扫码直达本站公开页（仅展示外观与「通知车主挪车」）→ 车主一键「我已挪走」并一对一关闭关联违停工单。
  2. **违停治理与僵尸车专项清理（`/bikes`）**：随手拍由上报人选定类型和地点，管理员确认合并重复工单；工单流转 `pending → notified → resolved`（定向通知必须先核实登记车辆）；僵尸车严格单向四阶段流转 `reported → public_notice → impounded → cleared`（约束 7 天公示与提前暂存规则）；停放区仅统计平台真实记录，不推断实时物理占用。
  3. **管理工作台、治理看板与月报导出（`/`、`/manage`、`/me`、`/stats`）**：前端统一为「学生视角 / 管理员视角」；管理工作台提供巡查领取反馈、按月筛选分页的车辆历程，支持浏览器直出 A4 治理月报 PDF 与微信页内预览链接；决策看板展示核心治理指标（零样本显示 `—`）。
  4. **迁移公告与查询（`/moves`、`/agent`）**：管理员按批次发布迁移前后照片及实际去向，学生可按地点、时间或照片查询。普通暂存点按现场规定自行取车，争议线下处理。旧认领与交接接口返回 410，保留历史存档。
  5. **统计**：累计迁移车次按公告数量字段求和，同车再次迁移计新车次。整图相似度仅作现场检索参考，离线只核对相同照片。

## 二、业务与安全红线
- **命名合规**：全站网页与应用文案中严禁出现校名全称，统一使用 `PTU`；严禁残留 `失物招领 / 寻物 / 拾主 / 智寻校园 / 交接码 / 模拟数据 / 电动车 / 电单车` 等旧词。
- **密钥零暴露**：`ZHIPU_API_KEY`、`DASHSCOPE_API_KEY`、`CAMPUS_ADMIN_TOKEN`、`CAMPUS_RESET_TOKEN` 严格仅服务端读取，绝不加 `NEXT_PUBLIC_` 前缀，绝不写入 Git、注释、报告或前端产物。
- **权限与隐私隔离**：
  - 公开接口（`/api/bikes/[id]`、`/api/violations`、`/api/zombies`、`/api/items`）严格走字段白名单，绝不返回 `frameNumber`、`contactInfo`、`secretHint`、`reporterId`、`ownerId`、`parkingZoneLabel`（扫码公开页）或 `embedding`。
  - 正式模式（`CAMPUS_DEMO_MODE=false`）下，管理员操作必须通过服务端 `CAMPUS_ADMIN_TOKEN`（`timingSafeEqual`）鉴权。
- **数据完整性**：车辆档案与治理台账不执行定长截断；相同车架号防并发重复登记。

## 三、工程门禁
任何代码改动提交前必须通过：
- `npm run typecheck`
- `npm run lint`
- `npm test`（Vitest 功能/组件测试，`tests/unit` + `tests/ui`）
- `npm run test:ui`（Playwright UI 测试；运行前先停止本机 `npm run dev`，避免 Next 16 dev 锁冲突；Windows 默认使用 Edge，其他平台设置 `PW_CHANNEL` 或安装 chromium）
- `npm run build`
- `npm run test:api`（隔离 SQLite、无真实 Key 环境，需先 `build`）
- `npm run test:enterprise`（需先 `build`）
- `npm run eval:ai`（默认离线；`--live` 才需要真实百炼 Key）
- 线上发布后执行只读验收：`npm run verify:live -- https://zx.xcxcl.top`

## 四、前端与交互约定（摘要）
- 当前主题：背景 `#17161E`，主强调色 `#CCF1F9`，危险/待处理数字 `#FF5A5F`；Token 统一维护在 `src/app/globals.css` 的 `@theme` 与 `docs/UI_GUIDELINES.md`。
- 顶栏 `RoleSwitcher` 为自定义下拉菜单；移动端 `≤899px` 底部导航为悬浮岛（滑动指示胶囊）；`.app-header` **禁止**添加 `backdrop-filter` / `transform` / `filter`。
- 全站禁止使用 `window.confirm` / `window.prompt` / `window.alert`，确认类交互统一使用 `ConfirmDialog`。
- 学生端已移除「骑行服务」「校园上报」标题、多余说明与顶部 `PTU ·` 小标签；不要重新加回；管理员治理工作台已移除「已登记车辆」统计列。
- 僵尸车管理端「上报已清理」对应 `PATCH /api/zombies/[id] { stage: "cleared" }` 并持久化；列表未清理在前、已清理归档最后。
- 详细规范见 [docs/UI_GUIDELINES.md](docs/UI_GUIDELINES.md)，新增/修改组件与页面前先阅读。
