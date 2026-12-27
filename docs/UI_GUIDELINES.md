# 骑迹 UI 设计系统与交互规范（交接）

> 适用：`src/app/globals.css`、`src/components/*`、`tests/e2e/app.spec.ts` 当前实现（含 `ConfirmDialog` 与僵尸车排序改动）。新增视觉前先读本文件，禁止臆造 token / 类名。

## 1. 主题与 Token

深色主题：背景 `#17161E`，主强调色 `#CCF1F9`，危险/待处理数字 `#FF5A5F`。`body` 背景叠加 `radial-gradient(900px 420px at 50% -120px, rgb(204 241 249 / 7%), transparent 70%)`，正文色 `--color-campus-ink`，`::selection` 使用 `rgb(204 241 249 / 28%)`。`layout.tsx` 的 `themeColor` 为 `#17161e`，`viewportFit: "cover"`；`src/app/icon.svg` 为 `#ccf1f9` 圆角底 + `#17161e` 自行车描边图标。

| Token（`@theme`） | 值 | 语义 / 用途 |
| --- | --- | --- |
| `--color-campus-bg` / `-paper` | `#17161e` | 页面背景、顶栏底、强调色上的文字色 |
| `--color-campus-panel` | `#1d1c27` | 面板/卡片/菜单/弹窗底 |
| `--color-campus-panel-soft` | `#252431` | 表单控件、次级按钮、悬停面板 |
| `--color-campus-soft` | `#223039` | 选中态、浅强调底、提示条 |
| `--color-campus-line` | `#2e2c3a` | 边框、分隔线 |
| `--color-campus-ink` | `#f4fbfd` | 主文字 |
| `--color-campus-muted` | `#a9b8bf` | 次级文字、占位符、图标弱化 |
| `--color-campus-brand` / `-mist` / `-sand` / `-navy` / `-deep` / `-ai` / `-terra` | `#ccf1f9` | 主强调色（历史别名均指向同一色） |
| `--color-campus-hover` / `-sand-hover` / `-navy-hover` / `-ai-hover` | `#b3e5f0` | 强调色悬停 |
| `--color-campus-ai-soft` / `-terra-soft` | `#223039` | 强调/待处理浅底 |
| `--color-campus-terra-line` | `#3b5b67` | 待处理/提前暂存提示边框 |
| `--color-campus-on-accent` | `#17161e` | 强调色按钮上的文字 |
| `--color-campus-danger` | `#ff5a5f` | 危险数字、危险确认按钮 |

其他派生值：控件边框 `#3a3848`、`user-invalid` `#f27b7b`/`#2b1a20`、错误提示条 `#ff9aa2` / `#6b2f38` / `#2b1a20`、菜单/选项悬停 `#2a2936`、危险悬停 `#ff7176`、骨架屏 `#242330`/`#2e2d3b`。圆角变量 `--radius-card: 0.9rem`、`--radius-control: 0.65rem`；阴影 `--shadow-card`、`--shadow-card-hover`。焦点统一 `outline: 2px solid var(--color-campus-brand); outline-offset: 2px`（`a/button/input/select/textarea:focus-visible`、`.campus-control:focus`、`#campus-content:focus-visible`）。字体栈为 SF Pro Display → PingFang SC → Microsoft YaHei → system-ui。

## 2. 排版与页面头部

- `.campus-width`：`min(74rem, 100% - 安全区留白)`，居中；`<640px` 两侧 ≥1rem，`≥640px` ≥1.5rem。
- `.campus-page-title`：`clamp(1.45rem, 1.2rem + 1vw, 1.95rem)`，字重 760，行高 1.2，用于每页唯一 `h1`。
- `.campus-page-desc`：`max-width: 42rem`，`0.78rem`（`≥640px` 0.84rem），`muted` 色，仅作一句功能说明。
- `.campus-section-title`：`0.92rem / 700`，可用于小节标题（当前多数小节用 `text-sm font-bold` 等价写法）。
- 说明：CSS 中**不存在** `.campus-page-head` 类；页面头部按现状用 `space-y-1` 容器、`navy-band` 或 `campus-panel` 头部条实现，勿引用不存在的类。
- 学生端已移除首页「骑行服务」标题与描述、`/bikes` 的「校园上报」标题及多余描述；顶栏 `PTU ·` 小标签已移除（现为 `骑迹 | PTU 校园骑行`）。**不要再加回来**；e2e 断言这两处 `h1` 数量为 0。
- 全站文案仅用 `PTU`，遵守项目命名红线。

## 3. 核心组件规范

### 顶栏与视角切换
- `DemoShell`：跳转链接 `.skip-link`（`跳到正文`）→ `header.app-header` → 角色切换提示 `.role-toast`（`role="status" aria-live="polite"`，1.8s）→ `children` → 移动端底部导航。
- `.app-header`：`position: sticky; top: 0; z-index: 20`，`safe-area-inset-top` 内边距。**禁止**添加 `backdrop-filter` / `transform` / `filter`，否则会破坏移动端 fixed 底部导航定位。
- 右上角 `RoleSwitcher`（`#demo-role`）：自定义下拉，不使用原生 `<select>`。触发器 `aria-haspopup="listbox"`、`aria-expanded`、`aria-controls`；菜单 `#role-switcher-menu` `role="listbox"`，选项 `role="option"` + `aria-selected`，两项固定为「学生视角（登记 · 上报 · 找车）」「管理员视角（治理 · 巡查 · 月报）」。键盘：触发器 ↑/↓ 打开；菜单内 ↑/↓ 循环、Home/End、Esc 关闭并回焦触发器、Tab 关闭；点击外部关闭；`prefers-reduced-motion` 关闭菜单动画与箭头过渡。切换写入 `sessionStorage` 键 `campus:demo-role` 并派发 `campus:demo-role-changed`，`useDemoRole()` / `useSwitchDemoRole()` 供页面消费。

### 移动端底部悬浮岛
- `≤899px` 显示 `nav.app-nav--mobile`（`aria-label="底部导航"`），桌面 `nav.app-nav--desktop`（`aria-label="主要导航"`）隐藏；两处共用 5 项：首页 `/`、上报(学生)/治理(管理员) `/bikes`（含 `/moves`）、小智 `/agent`（含 `/find`）、档案（学生 `/archive`、管理员 `/manage?view=fleet`）、我的（学生 `/me`）/ 管理台（管理员 `/me`，含 `/stats`）。
- 悬浮岛：`position: fixed; z-index: 40`，底部 `calc(0.7rem + env(safe-area-inset-bottom))`，宽度 `min(calc(100% - 1.5rem), 27rem)`，半透明底 + `backdrop-filter: blur(18px) saturate(150%)`，圆角 `1.35rem`。选中项由 `.app-nav__indicator` 胶囊表示：宽度 `(100% - 0.68rem) / 5`，`transform: translateX(calc(var(--nav-index, 0) * 100%))`，`transition: 460ms cubic-bezier(0.22, 1, 0.36, 1)`；无激活项时 `data-active-index` 缺失则隐藏胶囊。选中项 `aria-current="page"`，图标上移放大；`prefers-reduced-motion` 下禁用全部过渡。`≤899px` 时 `body` 预留 `calc(5.5rem + env(safe-area-inset-bottom))`，`html` 增加 `scroll-padding-block-end`。

### ConfirmDialog 自定义确认弹窗
- 组件 `src/components/confirm-dialog.tsx`：原生 `<dialog>` + `showModal()`，`aria-labelledby`/`aria-describedby`，`::backdrop` 模糊遮罩，打开时锁定 `html` 滚动，面板入场动画尊重 `prefers-reduced-motion`；`≤380px` 操作区改为两列等宽网格。
- Props：`open`、`title`、`description?`、`confirmLabel="确认"`、`cancelLabel="取消"`、`tone="primary" | "danger"`、`busy`、`confirmDisabled`、`children`、`onConfirm`、`onCancel`。危险确认加 `.confirm-dialog__danger` 及红底徽标；`busy` 时按钮显示「处理中…」且禁止取消/遮罩关闭；Esc 与点击遮罩会调用 `onCancel`。需要补充输入时用 `children` + `.confirm-dialog__field`（如 `/bikes` 提前暂存必填原因 `textarea`）。
- **禁止**再使用 `window.confirm` / `window.prompt` / `window.alert`（当前 `src/` 已清零；已接入：`/bikes` 僵尸车推进/提前暂存/合并工单、`/archive` 与 `/agent` 挪车确认、`/moves` 批次更正/结束/撤回，撤回为 `danger`）。注销车辆目前仍无确认步骤，后续改动应接入 `ConfirmDialog`。

## 4. 按钮 / 表单 / 卡片 / 指标 / 标签

- `.campus-button`：主按钮，`min-height: 2.75rem`，强调底 + `on-accent` 字，圆角 `--radius-control`，悬停发光、按下 `translateY(1px) scale(0.99)`（reduced-motion 取消）。变体：`.campus-button--primary-blue`（同 `.ai-button`，品牌色强调）、`.campus-button--secondary`（面板底 + `line` 边框，悬停品牌色字）。常用密度组合 `min-h-8/9 px-3.5 text-xs`；`(pointer: coarse)` 下小按钮提升到 `2.5rem`。
- `.campus-control`：输入框/下拉/文本域统一类，`min-height: 2.7rem`，`panel-soft` 底，`#3a3848` 边框，悬停 `sand`，聚焦 `brand`，`:user-invalid` 红色提示；`select` 右侧留 `2rem`。
- `.campus-panel`：标准面板（`#1d1c27` 底、`line` 边框、`1rem` 圆角、内高光、180ms 过渡）；列表分组用 `divide-y divide-campus-line`，避免卡片嵌套。
- `.campus-metric`：指标卡，`0.85rem` 圆角、`0.85rem` 内边距，悬停上浮 1px 并换 `panel-soft` 底；数字常用 `text-2xl font-extrabold tabular-nums`，零样本显示 `—`。
- 标签：`clean-pill`（筛选切换，`aria-pressed`）、`type-pill`（`data-type="found|lost"`）、`health-pill`（`--ok`/`--warn`）、`rank-track`（进度条，`--top` 强调首名）、`zone-tabs`、`campus-skeleton`、`navy-band`（页头横带）。状态标签以 Tailwind 原子类实现：违停 `pending/notified` 用 `bg-campus-terra-soft text-campus-terra border-campus-terra-line`，`resolved` 用 `bg-campus-soft text-campus-brand border-campus-line`；僵尸车 `reported` 为 `terra-soft/60 + muted`，`public_notice` 为 `terra`，`impounded`/`cleared` 为 `soft + brand`。

## 5. 各页面实现要点（以当前磁盘为准）

- `/`（`HomeWorkbench`）：学生端无 `h1` 与描述，核心服务 4 列（车辆登记 / 扫码挪车 / 违停上报 / 僵尸车上报），下有待响应挪车提醒条与迁移公告。管理员端 `h1`「治理工作台」，统计面板**保留两列**「待处理违停」（红色 `text-campus-danger`，口径为未结违停）与「待清理僵尸车」（品牌色，非 `cleared`），**已移除「已登记车辆」**；其下为今日待办、未结违停、僵尸车待办、重点停放区、治理月报、迁移公告发布，并套 `ManagementLayout`。
- `/archive`（`BikeArchiveHub`）：`navy-band` 头部，`h1` 学生「我的车辆档案」/管理员「全校车辆档案」（管理员另有描述），右上「+ 登记车辆」。卡片操作「二维码贴纸」「查迁移」（仅学生，链 `/agent?service=lost`）与页头登记按钮同为 `.campus-button min-h-9 px-3.5 text-xs`；二维码深色 `#17161e` / 白底 `#ffffff`，提示「扫码不显示电话和车架号」。挪车按钮经 `ConfirmDialog`（标题「确认已挪车」，确认「确认已挪走」）。
- `/bikes`：管理员显示 `h1`「停放治理」+ 描述，学生不显示；三 Tab 为学生「违停上报 / 僵尸车上报 / 停放指引」、管理员「违停 / 僵尸车清理 / 停放区」；顶部有「车辆迁移公告」入口。僵尸车区块 `aria-label="僵尸车专项清理"`，列表顺序按 `orderedZombies`：**未清理在前、已清理归档排在最后**（e2e 断言 3 条列表末项含「已清理归档」且为酒红色折叠单车）；管理员阶段链 `排查→公示→暂存→清理`，`impounded` 下一步文案为「上报已清理」，成功提示「已上报清理，该僵尸车已标记为已清理归档。」。合并工单、阶段推进、提前暂存（原因必填校验）统一走 `ConfirmDialog`。
- `/moves`：`h1`「车辆迁移公告」+ 描述；学生空态「暂无迁移公告」+「查看挪车提醒 ›」，按钮「用照片找车」；管理员按钮「发布公告」（`/moves?new=1`），发布表单含前后照片各 1–3 张、预览后「确认发布」。`ManageBatch` 更正/结束/撤回使用 `ConfirmDialog`。
- `/manage`（`OperationsDesk`）：默认 `view=patrol`；三视图标题/描述：`fleet`「全校车辆档案」/「搜索登记车辆，展开查看单车完整治理历程」（含「登记车辆」计数，测试按 `heading` 匹配）、`patrol`「巡查任务」/「领取巡查任务、回填现场反馈并跟踪处理进度」、`report`「治理月报」/「按月汇总违停治理指标，支持导出 A4 PDF 月报」。仅管理员可用，否则提示返回首页切换管理员视角。`ManagementLayout` 侧栏 9 项，桌面 4 项在移动端折叠为 4 列顶栏。
- `/stats`：`StatsAdminGate` 鉴权壳（未授权显示「治理看板仅管理员可见」）；`navy-band` 头部 `h1`「治理看板」+ 月度描述 + `StatsAdminLink`；6 张 `campus-metric`（车辆登记数、待处理违停红色、违停结案率、挪车响应率、待清理僵尸车、累计迁移车次），空样本 `—`；下方违停高发点位、未结违停排行、近七日工单、`CampusZoneMap`。
- `/me`：`navy-band` 头部 `h1`「我的」/「管理台」（管理员有描述与「刷新」）；快捷列表学生为我的车辆/待挪车/上报进度/车辆去向，管理员为发布迁移公告/违停与僵尸车/决策看板/今日简报；管理员额外展示「系统状态」健康项、遥测指标与审计行（`.audit-table-row`、`.arch-mono`）。无 `ConfirmDialog` 需求。
- `/agent`：`h1`「小智」+ 描述，右上「全部服务/收起服务」「清空」；快捷问题 2 列（`sm:4` 列），对话列表 `role="log" aria-label="小智服务"`，待挪车操作经 `ConfirmDialog`（确认「我已挪走」）；底部输入栏 `sticky`，移动端底部偏移 `calc(5.6rem + env(safe-area-inset-bottom))`，输入框 `aria-label="咨询小智"`，支持复制报告。另含 `/bikes/[id]` 公开页、`/moves/[id]` 详情与 `/find`（导航归入小智）。

## 6. 移动端与可访问性

- 断点：`899px`（切换桌面/移动导航、悬浮岛与底部留白）、`767px`（`.role-toast` 上移避让悬浮岛）、`380px`（顶栏隐藏 `.brand-sub`/`.brand-divider`、切换器紧凑、弹窗按钮两列）；另有 `640px`/`520px` 等局部适配。e2e 在 `390×844` 验证切换与底部导航，在 `320×780` 遍历 `/ /bikes /moves /agent /archive /me` 验证**无横向溢出**（`scrollWidth <= clientWidth`）且悬浮岛完整可见；`body` 设 `overflow-x: clip`。
- 触控：主要按钮 ≥44px 高（`2.75rem`），移动端 Tab/选项 `min-h-11`，粗指针下 `.clean-pill` 提升至 `2.35rem`，`touch-action: manipulation`；底部操作栏与 Toast 均叠加 `env(safe-area-inset-bottom)`，顶栏/相机弹层叠加 `safe-area-inset-top`。
- 焦点与键盘：所有原生交互元素可见 `:focus-visible` 强调描边；`.skip-link` 聚焦滑入；`#campus-content` 可编程聚焦；`RoleSwitcher`、Tab（`role="tablist"`/`aria-selected`）、`ConfirmDialog`（原生模态焦点陷阱）均支持键盘；动画统一提供 `prefers-reduced-motion` 降级（页面入场 `#campus-content` 仅 `no-preference` 生效）。图标默认 `aria-hidden`，仅图标按钮必须有 `aria-label`；动态提示使用 `role="status"`/`role="alert"`。

## 7. 严禁事项

1. 给 `.app-header` 添加 `backdrop-filter` / `transform` / `filter`（会破坏 fixed 底部导航定位）。
2. 使用 `window.confirm` / `window.prompt` / `window.alert`，新增确认一律用 `ConfirmDialog`。
3. 恢复「骑行服务」「校园上报」标题、学生端多余描述或顶栏 `PTU ·` 小标签。
4. 使用旧项目视觉（浅色底、旧卡片、旧导航、旧失物语义）或恢复已移除的管理员「已登记车辆」列。
5. 编造不存在的 token / 类名（如 `.campus-page-head` 并未定义）；改动前先对照 `globals.css`。
6. 在网页或文档中出现校名全称、`NEXT_PUBLIC_` 密钥或项目禁用旧词；公开界面不得暴露 `frameNumber` 等敏感字段。

## 8. 速查

| 项 | 值 |
| --- | --- |
| 背景 / 面板 / 浅底 | `#17161E` / `#1D1C27` / `#252431` |
| 强调 / 悬停 / 强调上文字 | `#CCF1F9` / `#B3E5F0` / `#17161E` |
| 边框 / 待处理边框 | `#2E2C3A` / `#3B5B67` |
| 正文 / 次文 / 危险 | `#F4FBFD` / `#A9B8BF` / `#FF5A5F` |
| 圆角 | 面板 `1rem`、指标 `0.85rem`、控件 `0.65rem`、悬浮岛 `1.35rem` |
| 断点 | `≤899` 移动导航、`≤767` Toast 避让、`≤380` 紧凑顶栏/双列弹窗按钮、`320` 无横向溢出 |
| 阴影 | `--shadow-card: 0 1px 2px rgb(0 0 0 / 30%)` |
