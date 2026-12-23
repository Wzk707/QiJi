# AGENTS.md — 智寻校园协同开发规范

> 本文件为 **Antigravity（项目主导 / 全栈与 UI 统筹）**、**Codex（GPT）** 与 **Muse** 的共享上下文与协同开发契约。修改任何代码前，请先阅读本文件与近期 `git log`。

## 交接快速入口
- [docs/HANDOFF.md](docs/HANDOFF.md)：下一会话交接入口（现状、启动门禁、目录地图、风险与开工清单）
- [docs/README.md](docs/README.md)：全量文档索引与推荐阅读顺序
- [docs/handoff-architecture.md](docs/handoff-architecture.md)：架构、数据层、AI 参数与部署交接
- [docs/handoff-rules.md](docs/handoff-rules.md)：竞赛与重构铁律、验收底线
- [docs/api-contract.md](docs/api-contract.md)：全量 API 契约
- [BACKEND_HANDOFF.md](BACKEND_HANDOFF.md)：后端接口与环境变量速查

---

## 1. 项目基本信息
- **作品名称**：智寻校园——校园失物招领服务平台
- **竞赛**：莆田学院计算机与大数据学院首届 AI+ 软件开发创新竞赛（主题：`AI+校园服务`）
- **参赛队员**：陈梁（队长）、王泽楷、易晨凯
- **交付截止**：2026 年 12 月 27 日（源码压缩包 + 5 分钟以内演示视频 + 作品说明文档 + 阿里云公网可访问 URL）
- **核心演示动线（严禁破坏）**：
  - 寻物闭环：`小智多轮对话/发图寻物 (/agent) → 匹配卡片 → 物品详情认领验证 (/items/[id]) → 解锁联系方式 → 双方确认交接 (/me)`
  - 招领双向闭环：`小智/首页识别“捡到/拾到”查寻物启事 → 一键带入线索发布招领 (/publish) → 立即匹配 (/items/[id]/matches) → 自动通知失主 → 认领与交接 → 寻物启事一键标记已找回`

---

## 2. 技术栈与已验收核心逻辑（严禁擅自推翻）
- **框架**：Next.js 16 (App Router) + React 19 + TypeScript + Tailwind CSS v4（部署于阿里云 ECS + Apache 反代 + systemd）
- **数据持久化**：双引擎架构——支持 **Node.js 24 原生 SQLite 3 WAL 事务库**（`CAMPUS_STORAGE_ENGINE=sqlite` / `CAMPUS_SQLITE_FILE`，9 张业务表 + `schema_migrations` 共 10 张，外键级联、不可变 `point_ledger`、`idempotency_keys`、`background_jobs`、`audit_logs`）与向后兼容的本地 JSON 存储（`data/campus.json`，内置种子向量缓存 `data/seed-embeddings.json` 支持毫秒级重置恢复；无持久化磁盘时自动降级内存态）。提供 `npm run db:migrate` 迁移与 `npm run db:backup` 热备恢复。
- **企业级横切能力（`src/lib/domain/*`）**：统一 `X-Request-Id` 请求链路追踪、关键写接口 `Idempotency-Key` 幂等重放与 `409` 冲突拦截、脱敏审计日志、HTTP/AI/匹配滑动窗口指标与管理员诊断接口 `GET /api/admin/diagnostics`。
- **识图与多轮对话 AI**：智谱 `glm-4v-flash` / `glm-4-flash`（`ZHIPU_API_KEY`），支持小智多轮上下文自然对话（`chat` / `collect` / `search` 三模式）、发图识物、发布页 AI 帮填与后台静默提取特征词。防冒领核验采用经队长确认的**混合方案 A**（2 道 AI 动态 4 选 1 位置/时间选择题 + 1 道物品定制开放细节题；纯特征发帖首题保持开放不泄题），评分结合通用口语/模糊归一化（含颜色冲突与数字冲突防护）及智谱语义评分，答对 ≥ 2 题解锁联系方式。
- **跨模态匹配核心（已实测验收）**：
  - 阿里云百炼 `tongyi-embedding-vision-flash`（768 维，`DASHSCOPE_API_KEY`），支持文字搜图 / 以图搜图与寻物/招领双向检索；
  - 双模态余弦相似度校准（针对百炼实测分布避免同模态饱和与跨模态低分噪音）：
    - 同模态（文↔文 / 图↔图）：`round(clamp(15 + 210 × (raw - 0.50), 15, 98))`（锚点 `0.50→15`、`0.70→57`、`0.90→98`）；
    - 跨模态（文↔图 / 图↔文）：`round(clamp(20 + 300 × raw, 20, 98))`（锚点 `0.05→35`、`0.20→80`、`0.26→98`）；
  - 多维加权打分：`向量 0.55 + 类别 0.15 + 地点 0.15 + 时间 0.15`，展示阈值 `>= 52`，并过滤明确品类冲突或「类别 0% 且特征分 < 60%」的低相关候选；
  - 多路召回：`向量 Top10 ∪ 标签匹配` 返回 Top5 按综合分降序展示，百炼不可用时自动退回标签匹配。
- **视觉语言约定**：
  - 全站采用克制纯净浅灰白底（`--color-campus-bg: #f6f8f7`）+ 纯白细边框卡片；
  - 校园主色：森绿（`--color-campus-brand: #0f6257`）用于普通业务；
  - AI 强调色：紫罗兰（`--color-campus-ai: #5b3fc4` + `✦` 标识）克制点缀于小智、AI 智能找物、AI 帮我填与 AI 防冒领核验。

---

## 3. 团队协同规则（Antigravity + Codex + Muse）
1. **主导与分工**：
   - **Antigravity（项目主导）**：统筹整体架构、演示动线验收、UI/UX 体验打磨、跨模块集成与线上部署。
   - **Codex / Muse（团队协作者）**：按约定任务负责后端接口稳定性、AI 能力与回归测试脚本、源码打包验收与说明文档等专项工作；涉及推翻已验收逻辑（匹配权重、认领安全规则）须先协商确认。
2. **禁止并发修改同一工作区**：同一时间只允许一位成员修改代码并执行 `git commit`，避免暂存区与文件覆盖冲突。
3. **提交前强制门禁**：
   - 必须通过 `npm run typecheck`、`npm run lint`、`npm run build`、`npm run test:api`、`npm run test:enterprise`、`npm run eval:ai` 和 `npm run check:deploy`。
   - 禁止读取本机配置或运行数据的审查，使用隔离副本及合成配置执行检查。部署前后可用 `npm run verify:live -- <URL>` 验收。
   - Commit message 必须写清**改了什么、为什么改**，方便下一位 AI 成员快速理解上下文。
4. **安全与隐私红线**：
   - 密钥仅放 `.env.local`（服务器 `/etc/zhixun-campus.env`），严禁硬编码、提交进 Git 或在任何日志/输出中打印；
   - 模拟数据保留莆田学院真实地标，数据看板与演示记录清晰标注模拟数据；
   - 注意 CSS 细节：`.app-header` 禁止添加 `backdrop-filter`/`transform`/`filter`，否则会为内部的移动端 `position: fixed` 底部导航创建包含块导致导航漂移到顶部。
