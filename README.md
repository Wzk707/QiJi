<div align="center">

# 智寻校园

**校园失物招领 AI 服务平台 —— 把「发现 → 发布 → 匹配 → 核验 → 交接」装进一次对话和一张照片**

[![Next.js](https://img.shields.io/badge/Next.js-16.5.3-0f6257?style=flat-square)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19.2-149eca?style=flat-square)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178c6?style=flat-square)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06b6d4?style=flat-square)](https://tailwindcss.com/)
[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A5%2020.9-339933?style=flat-square)](https://nodejs.org/)
[![SQLite](https://img.shields.io/badge/SQLite-WAL_v3-003b57?style=flat-square)](https://www.sqlite.org/wal.html)
[![AI](https://img.shields.io/badge/AI-%E8%B7%A8%E6%A8%A1%E6%80%81%E6%A3%80%E7%B4%A2-5b3fc4?style=flat-square)](#核心亮点)

莆田学院计算机与大数据学院首届 **AI+ 软件开发创新竞赛**参赛作品（主题：**AI+ 校园服务**）<br>
**软实251 陈梁（队长）、王泽楷、易晨凯** ｜ 交付截止 **2026-12-27**

</div>

> 面向莆田学院日常失物场景（覆盖李文正图书馆、渭庄食堂、弘文楼、渭庄大操场、林庐宿舍区、东区各学院教学楼等 **24 处真实地标**）的 Next.js 全栈单体稳定版（分支 `wzk`，HEAD `77995e4`）。首次启动自带 **18 条模拟数据**，右上角可切换「失主 / 拾主 / 管理员」演示身份，无需真实登录。

---

## 核心亮点

- **跨模态检索**：阿里云百炼 `tongyi-embedding-vision-flash`（768 维）支持文字搜图、以图搜图与失物 ↔ 招领双向检索。双模态余弦校准（同模态 `15 + 210 × (raw − 0.50)`、跨模态 `20 + 300 × raw`，封顶 98）+ 加权 `向量 0.55 / 类别 0.15 / 地点 0.15 / 时间 0.15`，展示阈值 `52`；Top 10 ∪ 标签命中取 Top 5 并过滤品类冲突与弱相关项；无 Key 自动降级标签 / 关键词匹配。
- **小智多轮助手**：`/agent` 支持多轮对话（`chat / collect / search / reset`）、寻物与招领双向意图、发图识物、线索纠错、广场统计问答与注入防护；会话级持续监控任务在新匹配出现时实时推送。
- **一拍即发 AI 帮填**：`/publish` 上传照片由 `glm-4v-flash` 生成名称、类别、颜色、标签与核验线索建议；发布后立即触发双向匹配并通知对方。
- **混合方案 A 防冒领**：最多 3 道动态题（典型 2 道位置 / 时间 4 选 1 + 1 道开放细节题；仅地点+时间线索时 2 题；纯特征发帖首题保持开放不泄题），答对 ≥ 2 题解锁联系方式；可判题不足或失败满 3 次转拾主人工复核。
- **双引擎持久化**：默认 JSON 文件，可切换 **SQLite 3 WAL（Schema v3，9 张业务表 + `schema_migrations`，含不可变 `point_ledger`、`idempotency_keys`、`background_jobs`、`audit_logs`）**；无写权限自动降级内存态。
- **企业级横切**：`X-Request-Id` 链路、`Idempotency-Key` 幂等重放与 `409` 冲突、滑动窗口限流、脱敏审计、Outbox 异步补算向量、`GET /api/admin/diagnostics` 诊断。
- **图片落盘**：`sharp` 校验并重编码为 WebP（≤ 1600px），保存至数据目录 `uploads/items/YYYY/MM/`，库中仅存 `/uploads/...` 路径；`images:migrate` 可迁移历史 Base64 图片。
- **运维与验收**：JSON → SQLite 迁移校验、`VACUUM INTO` 在线热备与 `uploads` 备份、`eval:ai` 基准评估、`verify:live` 9 项只读验收、无密钥源码打包。

---

## 核心演示动线

1. **寻物闭环**：`/agent` 小智多轮对话 / 发图寻物 → 匹配卡片 → `/items/[id]` 认领核验 → 解锁联系方式 → `/me` 双方确认交接。
2. **招领双向闭环**：`/agent` 或首页识别「捡到 / 拾到」→ 查寻物启事 → 一键带入线索发布 `/publish` → `/items/[id]/matches` 立即匹配 → 自动通知失主 → 认领与交接 → 寻物启事一键标记已找回。

> 两条动线受 [docs/handoff-rules.md](docs/handoff-rules.md) 保护，录屏脚本见 [docs/演示动线与团队分工.md](docs/演示动线与团队分工.md)。

---

## 页面与架构

| 页面 | 说明 | 页面 | 说明 |
| :--- | :--- | :--- | :--- |
| `/` | 广场：双 Tab、地标快筛、搜索入口 | `/items/[id]` | 详情、防冒领核验、解锁联系方式 |
| `/search` | 关键词与文字搜图 / 以图搜图 | `/items/[id]/matches` | 发布后立即匹配结果 |
| `/agent` | 小智多轮助手与持续监控 | `/me` | 我的：认领 / 复核 / 交接 / 通知 |
| `/publish` | 发布寻物 / 招领，AI 帮填 | `/stats` | 数据看板（标注模拟数据） |

![智寻校园系统架构总览](docs/assets/readme-architecture.svg)

- **技术栈**：Next.js `^16.5.3`（App Router）+ React `^19.2.0` + TypeScript `^5.9.0` + Tailwind CSS `^4.3.5` + `sharp 0.35.6`；Node.js `>= 20.9`（SQLite 引擎用内置 `node:sqlite`，推荐 24.x）。
- **AI 服务**：智谱 `glm-4v-flash`（识图）/ `glm-4-flash`（对话与核验辅助）；百炼 `tongyi-embedding-vision-flash`（768 维）。
- **接口**：`src/app/api` 共 14 个路由文件 / 19 个端点，另有 `GET /uploads/...` 读取落盘图片（合计 15 文件 / 20 端点），统一 JSON 响应与错误格式。完整契约见 [docs/api-contract.md](docs/api-contract.md)。
- **代码结构**：页面与路由在 `src/app`，组件在 `src/components`，AI 在 `src/lib/ai`，数据引擎与迁移在 `src/lib/db`，幂等 / Outbox / 审计 / 指标在 `src/lib/domain`。

---

## 快速开始

```bash
npm ci
cp .env.example .env.local   # 可选：不填任何 Key 也能离线降级演示
npm run dev                  # 访问 http://localhost:3000
# 生产：npm run build && npm run start
# 可选：npm run embedding:backfill  补算 768 维向量（自动读取 .env.local）
```

| 环境变量 | 必填 | 说明 |
| :--- | :---: | :--- |
| `ZHIPU_API_KEY` | 可选 | 智谱开放平台 Key（识图、小智对话、核验辅助） |
| `DASHSCOPE_API_KEY` | 可选 | 阿里云百炼 Key（768 维跨模态向量） |
| `AI_BASE_URL` / `AI_VISION_MODEL` / `AI_TEXT_MODEL` | 可选 | 默认 `https://open.bigmodel.cn/api/paas/v4`、`glm-4v-flash`、`glm-4-flash` |
| `CAMPUS_RESET_TOKEN` | 可选 | 启用演示数据重置与管理员接口校验（请求头 `x-campus-reset-token`） |
| `CAMPUS_STORAGE_ENGINE` | 可选 | `sqlite`（WAL 事务模式）或 `json`（默认兼容） |
| `CAMPUS_SQLITE_FILE` / `CAMPUS_DATA_FILE` | 可选 | 默认 `data/campus.sqlite` / `data/campus.json` |

- **数据与 `uploads`**：数据文件默认在 `data/`，`uploads/` 始终位于当前数据文件同目录（默认 `data/uploads/items/YYYY/MM/*.webp`），备份或迁移数据目录时请一并保留；`data/` 与 `.env.local` 已在 `.gitignore` 中，严禁提交。

---

## 脚本一览

| 命令 | 用途 |
| :--- | :--- |
| `dev` / `build` / `start` | 本地开发、生产构建、生产启动 |
| `lint` / `typecheck` | ESLint 检查、TypeScript 类型检查 |
| `test:api` | 核心业务与无 Key 降级接口冒烟测试 |
| `test:enterprise` | SQLite WAL、幂等、租约、Outbox、审计、热备自测 |
| `eval:ai` | 12 组校园样本检索评估 + 6 组缓存向量互配（支持 `--live`） |
| `db:migrate` | JSON → SQLite 迁移与深校验（支持 `--verify-only`） |
| `db:backup` | `VACUUM INTO` 在线热备、`uploads` 备份与离线恢复（`restore --offline-confirmed`） |
| `images:migrate` | Base64 图片迁移为 `uploads` 文件（支持 `--dry-run`） |
| `embedding:backfill` | 补算缺失的 768 维物品向量 |
| `check:deploy` | 上线前环境、权限与向量覆盖自检 |
| `verify:live` | 对已运行站点执行 9 项只读验收：`npm run verify:live -- http://<host>` |
| `package:source` | 生成不含密钥与运行数据的干净源码包 |

**提交前门禁**：`typecheck`、`lint`、`build`、`test:api`、`test:enterprise`、`eval:ai`、`check:deploy` 全部通过；审查与测试请用隔离副本，禁止读取本机 `.env.local` 或 `data/` 运行数据。

---

## 文档导航

| 文档 | 内容 |
| :--- | :--- |
| [docs/HANDOFF.md](docs/HANDOFF.md) · [docs/README.md](docs/README.md) | 下一会话交接入口 · 文档总索引 |
| [docs/handoff-architecture.md](docs/handoff-architecture.md) | 架构、目录、双引擎数据层、AI 参数与部署交接 |
| [docs/handoff-rules.md](docs/handoff-rules.md) | 演示动线、匹配算法、防冒领裁决、密钥红线与验收节点 |
| [docs/api-contract.md](docs/api-contract.md) | 全量接口契约（14 API 文件 / 19 端点 + `/uploads`） |
| [docs/开发与接口文档.md](docs/开发与接口文档.md) | 开发目录规划与接口说明 |
| [docs/企业级架构设计与改造方案.md](docs/企业级架构设计与改造方案.md) | ER 图、状态机、时序图与灾备手册 |
| [docs/改造报告与答辩技术亮点.md](docs/改造报告与答辩技术亮点.md) | 改造成果、实测数据与答辩亮点 |
| [docs/阿里云部署与更新指南.md](docs/阿里云部署与更新指南.md) | 阿里云 ECS 部署、更新与回滚 |
| [docs/需求文档.md](docs/需求文档.md) · [docs/演示动线与团队分工.md](docs/演示动线与团队分工.md) | PRD · 录屏动线与团队分工 |

> `docs/claude-boundary-review-2026-12-20.md`、`docs/claude-acceptance-fixes-2026-12-21.md`、`docs/claude-acceptance-fixes-round3-2026-12-21.md` 为历史评审与修复记录，仅供追溯，不代表当前状态。

---

## 数据、隐私与协作

- **模拟数据**：18 条校园模拟记录（`isDemo: true`）与 24 处真实地标，不含真实隐私；数据看板明确标注模拟数据。
- **隐私红线**：`contactInfo`、`secretHint`、`privatePlace`、`privateTime` 仅存服务端，核验通过或人工复核后才解锁；密钥仅放 `.env.local`（服务器私有配置），禁止入库、入日志或打包；小智对话带提示词注入防护。
- **认证边界**：当前为 `HttpOnly` 演示会话 Cookie（`campus_demo`）+ 角色切换，管理员高危操作校验 `CAMPUS_RESET_TOKEN`；全校正式上线前需接入学校统一身份认证。
- **分工**：Antigravity（项目主导 / 全栈与 UI 统筹 / 门禁与打包）、Codex（后端稳定性与部署）、Muse（文档、测试与答辩素材）；同一时间仅一人修改代码，禁止向 `main` 强推。
- **交付物**（2026-12-27 截止）：干净源码压缩包（`npm run package:source`）、5 分钟以内演示视频、作品说明文档、阿里云公网可访问 URL。

<div align="center">
<sub>智寻校园 · 对齐 HEAD <code>77995e4</code>（分支 <code>wzk</code>，2026-12-24）</sub>
</div>
