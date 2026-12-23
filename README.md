# 智寻校园——校园失物招领 AI 平台

莆田学院计算机与大数据学院首届 **AI+ 软件开发创新竞赛**参赛作品（主题：**AI+校园服务**）。  
参赛队伍：**软实251 陈梁（队长）、王泽楷、易晨凯**。

---

## 项目简介

「智寻校园」面向莆田学院日常校园失物场景（覆盖李文正图书馆、渭庄食堂、弘文楼、渭庄大操场、林庐宿舍区、东区各学院教学楼等 24 处真实校园地标），将多模态视觉理解、跨模态向量检索与防冒领核验融入「发现 → 发布 → 匹配 → 核验 → 交接」全流程：

- **广场与智能检索（`/`）**：支持文字搜图、以图搜图与地标快筛，移动端优先布局并兼顾桌面/投影浏览；模型不可用时自动降级关键词检索。
- **小智寻物助手（`/agent`）**：支持寻物 / 招领双向多轮对话、发图识物、线索纠错、公开广场问答与持续监控实时推送，并支持一键带入线索跳转发布页。
- **一拍即发（`/publish`）**：上传照片调用智谱 `glm-4v-flash` 自动填写品类、颜色与核验建议，内置 24 处莆田学院地标选择，发布后立即触发双向匹配并通知对方。
- **防冒领核验与交接闭环（`/items/[id]`、`/me`）**：联系方式与隐藏线索仅存服务端，验证/拾主复核通过后才解锁联系方式；支持交接留言、双方确认交接、寻物一键结案与管理员运行自检。
- **校园数据看板（`/stats`）**：统计月度寻回率、累计归还件数、平均首次匹配耗时、高发地点与双校区地标热力分布（明确标注模拟数据）。

---

## 技术栈

- **前端 / 全栈框架**：Next.js `^16.5.3`（App Router + Turbopack）、React `^19.2.0`、TypeScript `^5.9.0`、Tailwind CSS `^4.3.5`
- **数据处理与持久化**：Node.js `>= 20.9`（验证版本 `v24.14.1`）、原生 SQLite 3 WAL 事务引擎（v3，9 张规范化表）/ JSON 文件双引擎、`sharp 0.35.6`；用户上传图片经服务端校验、重编码为 WebP 后落盘到数据目录 `uploads/items/YYYY/MM/`，数据库仅保存 `/uploads/...` 短路径。
- **AI 服务**：
  - 阿里云百炼 `tongyi-embedding-vision-flash`（768 维跨模态向量检索 + 多维加权打分 + 标签兜底）
  - 智谱开放平台 `glm-4v-flash`（识图） / `glm-4-flash`（小智对话与核验辅助）

---

## 本地启动步骤

### 1. 安装依赖

```bash
npm ci
```

### 2. 配置环境变量（可选，不配置也可离线降级运行）

复制 `.env.example` 为 `.env.local`，按需填入**个人申请的** API Key（**禁止提交 `.env.local` 或共用密钥**）：

| 变量名 | 说明 |
| :--- | :--- |
| `ZHIPU_API_KEY` | 智谱开放平台 API Key（识图、小智对话、核验辅助） |
| `DASHSCOPE_API_KEY` | 阿里云百炼 API Key（768 维跨模态向量匹配） |
| `AI_BASE_URL` | 可选，默认 `https://open.bigmodel.cn/api/paas/v4` |
| `AI_VISION_MODEL` | 可选，默认 `glm-4v-flash` |
| `AI_TEXT_MODEL` | 可选，默认 `glm-4-flash` |
| `CAMPUS_RESET_TOKEN` | 可选，启用演示数据重置与管理员特权的校验令牌 |
| `CAMPUS_STORAGE_ENGINE` | 可选，存储引擎：`sqlite`（WAL 事务模式）或 `json`（默认兼容） |
| `CAMPUS_SQLITE_FILE` | 可选，SQLite 文件路径（默认 `data/campus.sqlite`） |
| `CAMPUS_DATA_FILE` | 可选，JSON 文件路径（默认 `data/campus.json`） |

### 3. 启动项目

```bash
# 本地开发模式
npm run dev

# 生产构建与启动
npm run build
npm run start
```

访问 `http://localhost:3000`。右上角提供「演示身份切换」（失主 / 拾主 / 管理员），无需真实登录即可体验完整闭环。

### 4. 可选：补算模拟物品 768 维向量

```bash
npm run embedding:backfill
```

---

## 工程门禁与常用脚本

```bash
npm run typecheck                     # TypeScript 类型检查
npm run lint                          # ESLint 检查
npm run build                         # Next.js 生产构建
npm run test:api                      # 核心业务与无 Key 降级接口冒烟测试
npm run test:enterprise               # SQLite WAL / 幂等 / 租约 / 热备企业级自测
npm run eval:ai                       # 12 组校园样本 AI 检索基准评估
npm run db:migrate                    # JSON → SQLite 迁移与深校验
npm run images:migrate                # 把数据库中的 Base64 图片迁移为 uploads 文件（支持 --dry-run）
npm run db:backup                     # 在线热备（VACUUM INTO）、uploads 图片备份与离线恢复
npm run check:deploy                  # 上线前环境与向量覆盖自检
npm run verify:live -- http://<host>  # 对已运行站点执行 9 项只读验收
npm run package:source                # 生成不含密钥和运行数据的干净源码包
```

---

## 团队交接与架构文档

- [docs/handoff-architecture.md](docs/handoff-architecture.md)：当前架构、目录结构、数据层现状（JSON/SQLite）、AI 模块参数与部署说明
- [docs/api-contract.md](docs/api-contract.md)：全量 14 个 API 契约（Spring Boot 前后端分离复刻依据）
- [docs/handoff-rules.md](docs/handoff-rules.md)：演示动线、匹配算法、防冒领裁决、密钥红线与 12-25 / 12-27 验收底线
- [docs/企业级架构设计与改造方案.md](docs/企业级架构设计与改造方案.md)：ER 图、状态机、时序图与灾备手册
- [docs/阿里云部署与更新指南.md](docs/阿里云部署与更新指南.md)：阿里云 ECS 部署与日常更新手册

---

## 模拟数据说明

- 首次启动自动初始化 **18 条莆田学院校园模拟数据**（`isDemo: true`），不含真实师生隐私；数据看板与模拟详情页均已标注模拟数据提示。
