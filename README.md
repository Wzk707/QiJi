# 智寻校园——校园失物招领服务平台

莆田学院计算机与大数据学院首届 **AI+ 软件开发创新竞赛**参赛作品（主题：**AI+校园服务**）。  
参赛队伍：**软实251 陈梁（队长）、王泽楷、易晨凯**。

---

## 项目简介

「智寻校园」面向莆田学院日常校园失物场景（覆盖李文正图书馆、渭庄食堂、弘文楼、渭庄大操场、林庐宿舍区、东区各学院教学楼等 24 处真实校园地标），将多模态视觉理解、跨模态向量检索与防冒领 AI 核验融入「发现 → 发布 → 匹配 → 验证 → 交接」全流程：

- **小智 AI 助手（`/agent`）**：支持**寻物 / 招领双向对话与发图匹配**，基于智谱 `glm-4-flash` / `glm-4v-flash` 提供多轮上下文自然对话、平台操作引导、持续监控实时推送、监控后补充线索重新比对，以及一键带入线索跳转发布页。
- **跨模态 AI 智能找物（`/`、`/items/[id]/matches`）**：基于阿里云百炼 `tongyi-embedding-vision-flash`（768 维）实现文字搜图与以图搜图，自动识别寻物/招领双向检索需求，结合多路召回（向量 Top10 ∪ 标签匹配）与多维加权打分（向量 `0.55` + 类别 `0.15` + 地点 `0.15` + 时间 `0.15`），采用双模态余弦校准（同模态 `15~98`、跨模态 `20~98`）并过滤品类冲突与低相关候选；模型不可用时自动退回标签匹配。
- **一拍即发（`/publish`）**：支持上传照片调用智谱 `glm-4v-flash` 自动填写品类、颜色、隐藏核验建议并在后台静默提取特征关键词；内置莆田学院地标选择与一键时间快捷选项，发布后立即触发双向匹配并自动向命中的对方发布者发送站内通知。
- **AI 防冒领验证与全链路闭环（`/items/[id]`、`/me`）**：基于拾主未公开线索自动出题评分（答对 ≥ 2 题通过，支持最多 3 次换题重试，连续 3 次失败或线索不足转拾主人工复核），**仅在验证通过后解锁拾主私密联系方式**；支持交接留言、双方确认交接与拾主积分激励，并支持失主一键将寻物启事标记「已找回」结案或下架删除。
- **校园数据看板与运行自检（`/stats`、`/me`）**：统计月度寻回率、累计归还件数、AI 平均首次匹配耗时、高频遗失地标与莆田学院双校区地标热力分布（页面明确标注模拟数据）；管理员视角提供 `/api/health` 系统运行自检面板。

---

## 环境与依赖版本

- **Node.js**：`>= 20.9.0`（开发验证版本 `v24.14.1`）
- **核心依赖**：
  - `next`: `^16.5.3`（App Router + Turbopack）
  - `react` / `react-dom`: `^19.2.0`
  - `tailwindcss`: `^4.3.5`
  - `sharp`: `0.35.6`
  - `typescript`: `^5.9.0`

---

## 快速启动步骤

### 1. 安装依赖

```bash
npm ci
```

### 2. 配置环境变量（可选，不配置也可离线降级演示）

将 `.env.example` 复制为 `.env.local` 并按需填入 API Key（**请勿将 `.env.local` 提交到 Git**）：

| 变量名 | 说明 |
| :--- | :--- |
| `ZHIPU_API_KEY` | 智谱开放平台 API Key（用于识图填表 `glm-4v-flash`、小智多轮对话与核验评分 `glm-4-flash`） |
| `DASHSCOPE_API_KEY` | 阿里云百炼 API Key（用于 `tongyi-embedding-vision-flash` 768 维跨模态向量匹配） |
| `AI_BASE_URL` | 可选，默认 `https://open.bigmodel.cn/api/paas/v4` |
| `AI_VISION_MODEL` | 可选，默认 `glm-4v-flash` |
| `AI_TEXT_MODEL` | 可选，默认 `glm-4-flash` |
| `CAMPUS_RESET_TOKEN` | 可选，启用 `/api/admin/reset` 重置演示数据时所需的校验令牌 |
| `CAMPUS_STORAGE_ENGINE` | 可选，存储引擎：`sqlite`（推荐 WAL 事务模式）或 `json`（默认兼容） |
| `CAMPUS_SQLITE_FILE` | 可选，SQLite 数据库文件路径（设置后自动启用 `sqlite` 引擎，默认 `data/campus.sqlite`） |
| `CAMPUS_DATA_FILE` | 可选，JSON 数据文件路径，默认 `data/campus.json` |

### 3. 本地开发与生产构建

```bash
# 本地开发模式
npm run dev

# 生产构建与启动
npm run build
npm run start
```

访问 `http://localhost:3000` 即可体验。页面右上角提供 **「演示身份切换」（失主 / 拾主 / 管理员）**，无需真实账号登录即可完整体验认领、复核与交接闭环。

### 4. 可选：为演示数据补算 768 维跨模态向量

配置 `DASHSCOPE_API_KEY` 后，可运行一次补算脚本为内置模拟物品生成向量并写入缓存：

```bash
npm run embedding:backfill
```

---

## 质量检查、部署验收与源码打包

小智监控归属当前演示会话，旧版未绑定会话的监控需重新匹配。

```bash
npm run typecheck                     # TypeScript 类型检查
npm run lint                          # ESLint 代码检查
npm run build                         # Next.js 生产构建
npm run test:api                      # 核心业务与无 Key 降级接口全链路冒烟测试
npm run test:enterprise               # 企业级 SQLite WAL / 幂等 / 账本 / 审计 / 任务队列 / 迁移热备自测
npm run eval:ai                       # 12 组莆田学院校园 AI 检索与缓存向量互配基准评估
npm run db:migrate                    # 将 data/campus.json 迁移至 SQLite 并校验 768 维向量一致性
npm run db:backup                     # 在线热备份（VACUUM INTO）与原子恢复工具
npm run check:deploy                  # 上线前环境与向量覆盖自检（不调用外部模型）
npm run verify:live -- http://<host>  # 对已运行站点执行 9 项只读公网验收
npm run package:source                # 生成不含密钥和运行数据的干净源码 ZIP 包
```

更多架构与运维文档：
- [docs/企业级架构设计与改造方案.md](docs/企业级架构设计与改造方案.md)（架构图、ER 图、状态机、时序图与灾备手册）
- [docs/改造报告与答辩技术亮点.md](docs/改造报告与答辩技术亮点.md)（实测指标对比、安全边界与答辩 QA）
- [docs/阿里云部署与更新指南.md](docs/阿里云部署与更新指南.md)（阿里云 ECS 部署与日常更新）

---

## 模拟数据说明

- 系统首次启动自动初始化 **18 条校园失物与招领模拟数据**（`isDemo: true`），全部使用模拟物品特征与模拟联系方式，不涉及真实师生隐私信息。
- 数据看板与演示详情页均已按竞赛要求标注模拟数据说明。
