<div align="center">

# 骑迹 · PTU 校园自行车管理平台

**让每一辆校园自行车都有迹可循。**

[![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=000000)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A520.9-5FA04E?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![SQLite](https://img.shields.io/badge/SQLite-WAL-003B57?logo=sqlite&logoColor=white)](https://www.sqlite.org/wal.html)
[![License](https://img.shields.io/badge/License-TBD-lightgrey)](#开源许可)

[在线演示](https://zx.xcxcl.top) · [核心功能](#核心功能) · [快速开始](#快速开始) · [系统架构](#系统架构) · [参与贡献](#贡献指南)

</div>

> 「骑迹」是一个面向高校校园自行车治理的开源实践项目：在不依赖地磁等硬件改造的前提下，通过**车辆电子档案、专属二维码贴纸、扫码挪车、违停与僵尸车治理、迁移公告及治理月报**，把学生与校园管理部门连接成一套轻量、可追溯的协作闭环。

---

## 目录

- [项目简介](#项目简介)
- [核心功能](#核心功能)
- [页面导览](#页面导览)
- [技术栈](#技术栈)
- [系统架构](#系统架构)
- [核心设计](#核心设计)
- [快速开始](#快速开始)
- [环境变量](#环境变量)
- [常用脚本](#常用脚本)
- [测试与质量门禁](#测试与质量门禁)
- [部署](#部署)
- [数据迁移与备份](#数据迁移与备份)
- [API 概览](#api-概览)
- [安全与隐私](#安全与隐私)
- [项目结构](#项目结构)
- [常见问题与排查](#常见问题与排查)
- [Roadmap](#roadmap)
- [贡献指南](#贡献指南)
- [开源许可](#开源许可)
- [致谢与相关文档](#致谢与相关文档)

---

## 项目简介

校园自行车数量多、停放分散，日常治理中普遍存在几个痛点：

- 乱停乱放后联系不到车主，挪车提醒依赖人工喊话；
- 车辆被集中迁移后，学生不知道车去了哪里；
- 长期占位的「僵尸车」缺少合规、可追溯的清理流程；
- 巡查与治理缺少统一台账，数据难以沉淀为月报与决策依据。

「骑迹」围绕这些真实问题，提供一套无需额外硬件即可落地的解决方案：

| 角色 | 能做什么 |
| :--- | :--- |
| **学生** | 登记车辆并生成专属二维码贴纸；扫码通知车主挪车；随手拍上报违停与僵尸车；被提醒后一键「我已挪走」；按地点、日期或照片查找迁移去向；通过小智查询个人车辆与上报进度 |
| **管理员** | 合并重复工单、核实车辆后定向通知挪车；领取巡查任务并回填现场反馈；按四阶段合规流程清理僵尸车；发布带前后照片的迁移公告；查看治理看板并导出 A4 治理月报 |

核心价值：**低门槛登记、隐私友好的扫码联系、可追踪的治理流程、可量化的数据依据**。

---

## 核心功能

### 车辆电子档案与扫码挪车

- 学生在 `/archive` 登记品牌、型号、车型、颜色、车架号（私密不公开）与车辆照片，可选择性授权照片相似分析。
- 系统使用 `qrcode` 生成指向 `/bikes/{id}` 的专属二维码贴纸；扫码公开页仅展示车辆外观与照片，**绝不公开车架号、联系方式等敏感信息**。
- 首页 `/` 支持真实相机取景或相册选图扫码：优先使用浏览器原生 `BarcodeDetector`，否则在 Worker 中用 `jsqr` 后台解码，仅接受同源 `/bikes/{id}` 链接。
- 扫码人可选择预设模板或自定义内容发送「挪车提醒」或普通留言。
- 车主可在 `/archive`、`/agent` 或 `/me` 确认「我已挪走」，**一对一关闭**对应的 `notified` 违停工单；车架号在车主视图中脱敏展示。

### 违停治理与巡查任务

- 学生随手拍上报：现场照片、违停类型（堵通道 / 占消防位 / 未入线 / 长期占位）、校区建筑地点与补充说明。
- 管理员可对系统提示的疑似重复工单选择「合并工单」或「分别处理」；已有巡查历史的工单不允许合并。
- 工单严格流转 `pending → notified → resolved`：发送定向挪车提醒前必须核实并绑定登记车辆，已通知的工单不可更换关联车辆。
- 车主确认挪走，或管理员「确认已清理」后结案；管理员结案时未响应的提醒将标记为管理员已结案。
- `/manage?view=patrol` 支持按「建议 / 未领取 / 我领取的 / 已反馈 / 全部」筛选巡查任务，支持批量领取（单次最多 20 项）、退回队列与现场反馈；领取超时可被接班，现场反馈仅记入巡查历史，不改变工单状态。

### 僵尸车专项清理

- 学生上报或管理员登记疑似长期占位车辆，记录车辆特征、校区/停放点/详细位置、说明与照片。
- 严格单向四阶段流转：

  ```text
  reported（待核查）→ public_notice（7 天公示）→ impounded（移至暂存）→ cleared（完成清理归档）
  ```

- 禁止跳级或回退；进入公示阶段写入 7 天公示截止时间，未到期需提前暂存时必须填写原因并留档（仅管理员可见）。

### 迁移公告与照片找车

- 管理员在 `/moves?new=1` 按批次发布迁移公告：原停放地点、具体位置、暂存地点、迁移数量、迁移时间与原因，并上传迁移前后现场照片（每组 1–3 张），预览后确认发布。
- 可在发布时勾选「已核实并同时结案」，关闭同地点未结违停工单；公告支持更正（保留「已更正」提示）、结束批次与撤回。
- 学生可在 `/moves` 按校区、原停放地点、迁移日期、暂存点筛选，或上传照片检索相似迁移现场（仅检索近 90 天内未结束、未撤回的批次；无检索服务时仅匹配完全相同的照片）。
- 累计迁移车次按公告数量字段求和，同一车辆再次迁移计为新车次。

### 小智服务助手

- **学生视角**（`/agent`）：支持我的车辆、挪车提醒、违停上报、上报进度、停车推荐、车辆去向、迁移公告、照片找车等任务；可在提醒卡片中直接确认「我已挪走」。`/find` 为「车辆去向」快捷入口。
- **管理员视角**（`/agent`）：支持今日简报、治理月报、重复违停、本周报告、逾期工单、公示到期、重点巡查、待处理工单、迁移公告、发布公告等任务，部分汇总结果支持一键复制报告。
- 支持结合校区、地点、日期/时段等上下文连续追问；未配置模型 Key 或调用失败时，自动退回本地规则问答。

### 管理工作台、治理看板与月报

- **管理工作台 `/manage`**：提供巡查任务（`view=patrol`）、车辆档案与单车历程（`view=fleet`，支持搜索、时间/类型筛选与分页加载）、治理月报（`view=report`，支持本月/上月切换）三种视图。
- **治理月报**：支持在浏览器中直接绘制并导出单页 A4 PDF；微信内置浏览器提供页内长按保存预览、分享 PDF 或复制月报链接。
- **治理看板 `/stats`**：展示车辆登记数、待处理违停、违停结案率、挪车响应率、待清理僵尸车、累计迁移车次（零样本指标显示 `—`），以及违停高发点位、未结违停排行、近七日工单趋势与三区违停分布。
- **我的 `/me`**：学生端汇总我的车辆、待挪车、上报进度、车辆去向与迁移提醒；管理员端展示系统状态、P95/5xx、模型调用情况、异步补偿任务与近期审计记录。
- 统计与看板只基于平台真实上报与治理记录，不推断实时物理空位。

---

## 页面导览

| 路由 | 面向角色 | 功能说明 |
| :--- | :--- | :--- |
| `/` | 学生 / 管理员 | 双视角首页：学生端为骑行服务入口、最新迁移公告与个人提醒；管理员端为治理概览、今日待办与月报摘要。演示模式下可切换视角 |
| `/archive` | 学生（管理员可查看全校档案） | 车辆登记、二维码贴纸展示、待挪车确认、扫码记录与档案注销 |
| `/bikes/[id]` | 公开（扫码直达） | 车辆公开外观与照片，选择模板或自定义内容通知车主挪车/留言 |
| `/bikes` | 学生 / 管理员 | 违停工单上报与处理、僵尸车台账与四阶段流转、停放区指引；支持 `?report=1`、`?tab=zombies`、`?tab=zones` |
| `/moves` | 学生 / 管理员 | 迁移公告列表与筛选、照片找车（`?photo=1`）、管理员发布公告（`?new=1`） |
| `/moves/[id]` | 公开（管理员可操作） | 公告详情与前后现场照片；管理员可更正、结束批次或撤回 |
| `/find` | 学生 | 小智「车辆去向」快捷入口 |
| `/agent` | 学生 / 管理员 | 小智服务助手，按当前视角办理任务与连续追问 |
| `/manage` | 管理员 | 巡查任务、车辆档案与单车历程、治理月报与 PDF 导出 |
| `/stats` | 管理员 | 治理看板、热点点位与趋势 |
| `/me` | 学生 / 管理员 | 学生个人汇总与迁移提醒；管理员系统状态与审计 |
| `/publish`、`/items/[id]` | 兼容入口 | 历史链接保留并重定向至 `/moves` |

---

## 技术栈

| 层次 | 技术 / 版本 | 用途 |
| :--- | :--- | :--- |
| 运行时 | Node.js `>=20.9.0`（SQLite 引擎依赖内置 `node:sqlite`，生产环境推荐 Node 24） | 服务端运行与脚本执行 |
| 全栈框架 | Next.js `^16.5.3`（App Router、Route Handlers、`server-only`） | 页面渲染与 API 路由 |
| 前端 | React `^19.2.0`、TypeScript `^5.9.0`（`strict`） | 客户端交互与类型约束 |
| 样式 | Tailwind CSS `^4.3.5`、`@tailwindcss/postcss` | 移动端优先的响应式界面 |
| 存储 | Node 内置 `node:sqlite`（WAL）与 JSON 文件双引擎 | 事务型持久化与兼容模式 |
| 图像处理 | `sharp` `0.35.6`、浏览器 Canvas | 图片压缩、缩略图生成与月报绘制 |
| 二维码 | `qrcode` `^1.5.4`、`jsqr` `1.4.0`、原生 `BarcodeDetector` | 车辆二维码生成与相机/相册扫码 |
| 视觉与对话 AI | 智谱开放平台：`glm-4v-flash`、`glm-4-flash` | 识图、违停识别与小智服务问答 |
| 跨模态检索 | 阿里云百炼 `tongyi-embedding-vision-flash`（768 维） | 图文召回、相似车辆与迁移现场检索 |
| 工具链 | ESLint `^9.0.0`、`tsx` `^4.23.16` | 代码检查、迁移、评估与冒烟测试 |

---

## 系统架构

```mermaid
flowchart TD
  subgraph Client["浏览器端"]
    UI["Next.js 页面<br/>SSR + 客户端组件"]
    SCAN["相机 / 相册扫码<br/>BarcodeDetector / jsQR Worker"]
    QRGEN["qrcode 生成车辆二维码"]
    PDF["Canvas 绘制治理月报<br/>浏览器导出 A4 PDF"]
  end

  subgraph API["API Route 层 · src/app/api"]
    MW["公共中间件<br/>Request-Id · 限流 · 会话 · 校验 · 幂等"]
    GOV["治理接口<br/>bikes · violations · zombies · relocations"]
    CORE["业务与 AI 接口<br/>items · agent · ai · admin · stats"]
  end

  subgraph Domain["业务领域层 · src/lib"]
    DB["数据访问与迁移<br/>store · sqlite-engine · migrations"]
    RULES["治理规则与报表<br/>item-query · parking-zones · governance-report"]
    AI["AI 能力<br/>provider · analyze · embedding · discovery · agent"]
    OPS["横切能力<br/>idempotency · jobs · audit · telemetry"]
    MEDIA["媒体处理<br/>item-photo · monthly-pdf · sharp"]
  end

  subgraph Storage["存储层"]
    SQL[("SQLite WAL")]
    JSON[("JSON 文件<br/>原子替换")]
    MEM[("进程内存<br/>降级模式")]
    SEED[("seed-embeddings.json")]
  end

  subgraph Ext["外部服务"]
    ZHIPU["智谱开放平台"]
    DASH["阿里云百炼"]
  end

  UI --> SCAN
  UI --> QRGEN
  UI --> PDF
  UI -->|"HTTPS JSON"| MW
  SCAN -->|"同源 /bikes/{id}"| UI
  MW --> GOV
  MW --> CORE
  GOV --> DB
  CORE --> DB
  GOV --> RULES
  CORE --> RULES
  CORE --> AI
  DB --> SQL
  DB --> JSON
  SQL -.->|"不可写 / IO 错误"| MEM
  JSON -.->|"写入失败"| MEM
  DB -.-> SEED
  AI -->|"超时降级"| ZHIPU
  AI -->|"超时降级"| DASH
  OPS -.->|"Outbox 后台补算"| AI
  MEDIA --> SQL
```

**业务闭环概览：**

```mermaid
flowchart LR
  A["学生登记车辆"] --> B["生成专属二维码贴纸"]
  B --> C["扫码直达公开页"]
  C --> D["发送挪车提醒 / 留言"]
  D --> E["车主确认「我已挪走」"]
  E --> F["一对一关闭关联违停工单"]
  G["管理员发布迁移公告"] --> H["学生按地点 / 日期 / 照片查询"]
  I["随手拍上报违停 / 僵尸车"] --> J["管理员核实、合并与合规处置"]
```

---

## 核心设计

### 数据持久化与一致性

- **双存储引擎**：支持 `node:sqlite` WAL 事务引擎（推荐）与 JSON 文件引擎；JSON 模式通过临时文件 + 原子重命名写入（权限 `0600`）。
- **自动降级**：存储不可写或发生 I/O 错误时降级为进程内内存存储，并通过 `/api/health` 的 `storageMode` 字段暴露当前模式。
- **幂等写入**：`POST /api/bikes` 等写接口支持 `Idempotency-Key`，键值与规范化载荷分别做 SHA-256；24 小时内重放原响应，同键不同载荷返回 `409`。SQLite 模式结合租约与 `owner_token` 校验令牌。
- **Outbox 后台任务**：向量生成失败时在同一事务内写入 `background_jobs`，后台 Worker 定期巡检、按指数退避重试，并在写入前校验内容指纹与租约归属，避免旧任务覆盖新内容。
- **可观测与审计**：统一错误体与 `X-Request-Id`；审计日志对操作者 ID 脱敏并按字段黑名单过滤敏感元数据；`/api/admin/diagnostics` 汇总存储、任务队列、指标与近期审计。

### AI 能力与离线降级

- **智谱开放平台**：`glm-4v-flash` / `glm-4-flash` 用于识图填表、违停识别与小智服务问答，统一在服务端 `provider.ts` 中调用并做超时控制。
- **阿里云百炼**：`tongyi-embedding-vision-flash` 提供 768 维图文向量，用于迁移现场照片检索与相似车辆提醒；迁移现场检索仅覆盖近 90 天有效公告。
- **无 Key 也能跑**：未配置 `ZHIPU_API_KEY` 或 `DASHSCOPE_API_KEY` 时，系统自动退回本地规则/标签匹配与离线向量缓存，不会阻塞核心治理流程。

### 二维码与扫码隐私

- 二维码指向本站 `/bikes/{id}` 公开页；扫码页面只放行同源车辆链接，防止恶意二维码跳转。
- 公开接口采用字段白名单，仅返回展示所需字段；车架号在车主视图中脱敏，完整车架号在登记时做唯一性校验。
- 会话 Cookie 为 HttpOnly 随机值，服务端通过 SHA-256 派生操作者键并区分学生/管理员视角。

---

## 快速开始

### 环境要求

- **Node.js** `>=20.9.0`（生产与 SQLite 相关脚本推荐使用 **Node.js 24.x**）
- **npm**（仓库包含 `package-lock.json`，推荐使用 `npm ci`）
- 可选：`sharp` 在 Windows 与 Linux 下的原生依赖不同，请勿跨平台复制 `node_modules`

### 安装与启动

```bash
# 1. 安装依赖
npm ci

# 2. 准备环境变量（可选，不配置也能离线降级运行）
cp .env.example .env.local    # Windows PowerShell: Copy-Item .env.example .env.local

# 3. 启动开发服务，默认 http://localhost:3000
npm run dev

# 4. 生产构建与启动
npm run build
npm run start
```

> 首次运行如希望使用 SQLite 引擎，可在 `.env.local` 中设置 `CAMPUS_STORAGE_ENGINE=sqlite` 与 `CAMPUS_SQLITE_FILE=data/campus.sqlite`；未配置时默认兼容 JSON 存储。也可先执行 `npm run db:migrate` 将现有 JSON 数据迁移到 SQLite。

---

## 环境变量

复制 `.env.example` 为 `.env.local` 后按需填写。**所有密钥与管理员令牌仅服务端读取，严禁添加 `NEXT_PUBLIC_` 前缀或提交进 Git。**

| 变量名 | 必填 | 默认值 / 示例 | 说明 |
| :--- | :--- | :--- | :--- |
| `ZHIPU_API_KEY` | 否 | 空 | 智谱开放平台服务端 Key，用于视觉与文本模型；不配置则 AI 功能降级 |
| `AI_BASE_URL` | 否 | `https://open.bigmodel.cn/api/paas/v4` | 智谱接口基址 |
| `AI_VISION_MODEL` | 否 | `glm-4v-flash` | 视觉模型名称 |
| `AI_TEXT_MODEL` | 否 | `glm-4-flash` | 文本模型名称 |
| `DASHSCOPE_API_KEY` | 否 | 空 | 阿里云百炼服务端 Key，用于 768 维跨模态向量检索；不配置则走离线兜底 |
| `CAMPUS_DEMO_MODE` | 否 | 留空即 `true` | `true` 允许演示视角切换；设为 `false` 进入正式模式，管理员操作需校验服务端令牌 |
| `CAMPUS_ADMIN_TOKEN` | 正式模式下必需 | 空 | 正式模式管理员鉴权令牌（服务端常量时间比对） |
| `CAMPUS_RESET_TOKEN` | 否 | 空 | 配置后启用演示数据重置与管理员强制处置能力；留空则关闭 |
| `CAMPUS_STORAGE_ENGINE` | 否 | 留空兼容 JSON | `sqlite` 启用 SQLite WAL；`json` 强制 JSON 引擎 |
| `CAMPUS_SQLITE_FILE` | 否 | 留空（默认 `data/campus.sqlite`） | 设置后自动启用 SQLite 引擎 |
| `CAMPUS_DATA_FILE` | 否 | 留空（默认 `data/campus.json`） | JSON 数据文件路径；以 `.sqlite/.sqlite3/.db` 结尾时也会启用 SQLite |

---

## 常用脚本

`package.json` 中的全部脚本：

| 命令 | 用途 | 依赖真实 Key / 前置条件 |
| :--- | :--- | :--- |
| `npm run dev` | 启动 Next.js 开发服务 | 否 |
| `npm run build` | Next.js 生产构建 | 否 |
| `npm run start` | 启动生产服务 | 需先执行 `build` |
| `npm run lint` | ESLint 全仓检查 | 否 |
| `npm run typecheck` | `tsc --noEmit` 类型检查 | 否 |
| `npm test` | 运行 Vitest 功能与组件测试（业务逻辑 + jsdom 组件交互） | 否 |
| `npm run test:functional` | 仅运行 `tests/unit` 功能测试 | 否 |
| `npm run test:components` | 仅运行 `tests/ui` 组件测试（Testing Library + jsdom） | 否 |
| `npm run test:ui` | 运行 Playwright 浏览器 UI/E2E 测试（自动启动 3100 端口与隔离测试库） | 否；非 Windows 环境需配置 `PW_CHANNEL` 或安装 Playwright 浏览器 |
| `npm run test:all` | 依次运行 Vitest 与 Playwright UI 测试 | 否 |
| `npm run test:api` | 核心治理业务、权限与无 Key 降级接口回归 | 否；需先 `build` |
| `npm run test:enterprise` | SQLite WAL、幂等、租约、Outbox、迁移深校验与热备自测 | 否；需先 `build` |
| `npm run eval:ai` | 离线检索评估（`--json` 输出 JSON，`--live` 调用真实百炼） | 默认否；`--live` 需 `DASHSCOPE_API_KEY` |
| `npm run demo:rehearse` | 在临时 SQLite 中生成演练数据并启动演示服务（端口 3399） | 否；需先 `build` |
| `npm run db:migrate` | JSON → SQLite 迁移与逐字段/向量一致性校验；支持 `--verify-only` | 否 |
| `npm run db:backup` | 数据热备（SQLite 使用 `VACUUM INTO`）与离线恢复 | 否 |
| `npm run check:deploy` | 上线前环境、密钥配置、数据目录与向量覆盖自检 | 需存在 `.env.local` |
| `npm run embedding:backfill` | 为缺少向量的记录补算 768 维向量 | 有补算需求时需 `DASHSCOPE_API_KEY` |
| `npm run verify:live -- <站点根地址>` | 公网/本地只读验收（健康、核心接口、页面可达性等 16 项） | 否 |
| `npm run package:source` | 生成不含密钥与运行数据的干净源码包 | 否 |

---

## 测试与质量门禁

任何代码改动提交前，建议完整执行以下检查：

```bash
npm run typecheck
npm run lint
npm test
npm run test:ui
npm run build
npm run test:api
npm run test:enterprise
npm run eval:ai
npm run check:deploy
npm run verify:live -- https://zx.xcxcl.top
```

- `npm test` 使用 Vitest：`tests/unit` 覆盖治理报表、停放区统计、AI 特征与向量校准、公开字段白名单、重复工单判定、请求校验与会话哈希；`tests/ui` 使用 Testing Library + jsdom 覆盖顶部视角切换组件的点击、键盘与外部点击交互。
- `npm run test:ui` 使用 Playwright（`tests/e2e`）在真实浏览器中验证首页、视角切换、上报/迁移/小智页面、管理员工作台、僵尸车清理持久化与移动端导航；会自动清理并启动独立的 `data/test-e2e.sqlite` 测试库，不影响本地数据。运行前请先停止本机 `npm run dev`（Next 16 dev 锁会阻止第二个 dev server 启动），Windows 默认使用 Edge。
- `test:api`、`test:enterprise` 与 `demo:rehearse` 会启动构建产物，因此需先执行 `npm run build`。
- 测试脚本使用系统临时目录与独立数据库，并主动清空 AI Key，不会污染 `data/` 目录。
- `eval:ai` 默认完全离线、零外部调用；只有显式追加 `--live` 才会请求真实百炼接口。
- `verify:live` 仅执行只读 GET 验收，不创建会话、不携带 Cookie、不调用模型。

---

## 部署

仓库提供基于 Linux + Node.js 24.x + 进程守护 + 反向代理的部署说明，完整步骤见 [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)。核心流程如下：

```bash
# 以服务账号在项目根目录执行
npm ci --include=dev --include=optional
npm run build
npm run embedding:backfill
npm run check:deploy
```

1. 由 `.env.example` 生成 `.env.local`（权限 `600`），填写实际数据路径、密钥与正式模式下的 `CAMPUS_ADMIN_TOKEN`。
2. 使用 PM2 或 systemd 守护进程，仅监听回环地址 `127.0.0.1:3000`。
3. 通过 Nginx 或宝塔面板反向代理绑定域名与证书，并正确传递 HTTPS 协议头。
4. 部署完成后执行只读验收：

   ```bash
   curl -fsS http://127.0.0.1:3000/api/health
   npm run verify:live -- http://127.0.0.1:3000
   npm run verify:live -- https://<你的域名>
   ```

5. 日常更新：先执行 `npm run db:backup` 备份数据，按 `git pull --ff-only` → `npm ci` → `npm run build` → 自检 → 重启 → `verify:live` 的顺序发布，失败时可切回上一可用提交与备份。

---

## 数据迁移与备份

```bash
# JSON → SQLite 迁移（目标已存在时会先自动热备）
npm run db:migrate -- --from data/campus.json --to data/campus.sqlite

# 仅校验 SQLite 与 JSON 数据一致性
npm run db:migrate -- --verify-only --from data/campus.json --to data/campus.sqlite

# 在线热备（默认输出到 backups/）
npm run db:backup -- backup --target data/campus.sqlite --out-dir backups

# 停服后离线恢复（自动保留原文件为 .pre-restore.bak）
npm run db:backup -- restore --offline-confirmed --from backups/campus-backup-<时间>.sqlite --to data/campus.sqlite
```

- 备份会同时复制同目录的 `seed-embeddings.json`（若存在），并输出记录数与 `sha256` 校验信息。
- 恢复操作必须人工停服并显式附加 `--offline-confirmed`；脚本不会自动检测其他进程。
- 切换存储引擎或升级前建议先执行一次 `db:backup`，迁移失败时保留原 JSON 文件即可回退。

---

## API 概览

所有接口统一返回 `{ error: { code, message, requestId } }` 错误结构，并带 `Cache-Control: no-store` 与 `X-Request-Id` 响应头。

| 分组 | 主要路由 | 说明 |
| :--- | :--- | :--- |
| 会话与基础 | `POST /api/session`、`GET /api/health`、`GET /api/me`、`GET /api/stats`、`GET /api/parking-zones` | 演示会话、健康状态、个人汇总、统计看板与停放区记录 |
| 车辆档案与扫码 | `GET/POST /api/bikes`、`GET/DELETE /api/bikes/[id]`、`POST/PATCH /api/bikes/[id]/messages` | 车辆登记与列表、公开扫码页、扫码留言、车主确认挪车并关闭对应工单 |
| 违停与僵尸车 | `GET/POST /api/violations`、`PATCH /api/violations/[id]`、`GET /api/violations/duplicates`、`GET/POST /api/zombies`、`PATCH /api/zombies/[id]` | 随手拍上报、管理员通知/合并/拆分/结案、僵尸车四阶段推进 |
| 迁移公告 | `GET/POST/PATCH /api/relocations`、`POST /api/relocations/search` | 公告查询、发布、更正/结束/撤回与照片检索 |
| 车辆广场兼容接口 | `GET/POST /api/items`、`GET/PATCH/DELETE /api/items/[id]` | 公开列表与详情、发布与下架（支持幂等与异步向量补算） |
| AI 与助手 | `POST /api/ai/analyze-image`、`POST /api/ai/match`、`GET/POST /api/agent`、`POST /api/agent/service` | 识图与匹配、对话助手、业务办理指引；旧核验入口 `/api/ai/verify` 已关闭 |
| 管理运维 | `GET /api/admin/diagnostics`、`GET/POST /api/admin/operations`、`POST /api/admin/reset` | 运行诊断、巡查任务与车辆历程、数据重置 |
| 已停用接口 | `GET/POST /api/claims`、`PATCH /api/claims/[id]` | 返回 `410`，提示前往迁移公告查询，保留历史存档（`GET /api/claims/[id]` 当前为 `405`） |

更完整的接口说明、鉴权与错误约定见 [docs/API.md](docs/API.md)；架构说明见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

---

## 安全与隐私

- **密钥零暴露**：`ZHIPU_API_KEY`、`DASHSCOPE_API_KEY`、`CAMPUS_ADMIN_TOKEN`、`CAMPUS_RESET_TOKEN` 仅通过 `server-only` 在服务端读取，不进入前端产物或 Git 历史。
- **字段级白名单**：公开接口严格剥离车架号、联系方式、上报人标识、内部审核字段与向量数据；用户身份与原始会话 Cookie 通过哈希解耦。
- **演示 / 正式双模式鉴权**：默认演示模式便于体验视角切换；正式模式（`CAMPUS_DEMO_MODE=false`）下，管理操作必须携带服务端校验的 `CAMPUS_ADMIN_TOKEN`（常量时间比对）。
- **请求防护**：JSON 请求体上限 32 KB，含图片请求约 3.5 MB，并校验图片魔数；写接口具备滑动窗口限流，超限返回 `429` 与 `Retry-After`。
- **源码打包检查**：`npm run package:source` 会在导出前检测已提交的环境文件、敏感变量与密钥泄漏并中止打包。
- **数据与文案合规**：页面文案统一使用 `PTU` 代称，不出现学校全称；治理看板零样本显示 `—`，不展示虚构统计数据。

---

## 项目结构

```text
.
├── package.json                 # 依赖、Node 引擎与全部 npm 脚本
├── next.config.ts               # 安全响应头与静态资源缓存策略
├── tsconfig.json                # 严格模式与 @/* 路径别名
├── AGENTS.md                    # 协作规范、业务红线与工程门禁
├── .env.example                 # 环境变量样例（敏感项均为空）
├── vitest.config.mts            # Vitest 功能 / 组件测试配置
├── playwright.config.ts         # Playwright 浏览器 UI 测试配置
├── docs/                        # 交接、架构、API、测试、UI、部署文档（含 legacy 旧文档）
├── tests/                       # unit / ui / e2e 自动化测试
├── public/images/demo/          # 静态图片资源（部分属于旧项目遗留）
├── scripts/                     # 冒烟、企业级自测、迁移、备份、评估与验收脚本
└── src/
    ├── app/
    │   ├── page.tsx             # 首页（学生 / 管理员双视角）
    │   ├── archive/ bikes/ moves/ manage/ me/ stats/ agent/ find/
    │   └── api/                 # Route Handlers 与公共中间件
    │       ├── _http.ts         # 统一响应、错误封装与 X-Request-Id
    │       ├── _session.ts      # 演示会话、角色与管理员令牌校验
    │       ├── _rate-limit.ts   # 滑动窗口限流
    │       ├── _validation.ts   # 请求体大小与图片魔数校验
    │       └── bikes/ violations/ zombies/ relocations/ items/ agent/ ai/ admin/ ...
    ├── components/              # 业务组件、二维码、扫码器、Worker 与 UI 原语
    ├── lib/
    │   ├── db/                  # 双存储引擎、迁移、种子数据与字段白名单
    │   ├── domain/              # 幂等、后台任务、审计与遥测
    │   ├── ai/                  # 模型接入、识图、向量检索与小智助手
    │   └── *.ts                 # 停放区、治理月报、月报 PDF 等业务逻辑
    └── types/                   # API、车辆、迁移、助手与运维类型契约
```

---

## 常见问题与排查

<details>
<summary><b>健康接口返回 <code>storageMode="memory"</code> 怎么办？</b></summary>

说明数据目录不可写或数据库读取失败，此时新增记录会随进程退出而丢失。请检查运行账号、工作目录、挂载权限及 `CAMPUS_DATA_FILE` / `CAMPUS_SQLITE_FILE` 的实际路径，恢复权限或从备份恢复后重启。
</details>

<details>
<summary><b><code>check:deploy</code> 提示向量覆盖不足或缺少 <code>.env.local</code></b></summary>

先由 `.env.example` 复制生成 `.env.local` 并填写配置；向量覆盖不足时执行 `npm run embedding:backfill`（需配置 `DASHSCOPE_API_KEY`）后重跑自检。
</details>

<details>
<summary><b>浏览器反复要求开启演示会话</b></summary>

检查 `POST /api/session` 下发的 `campus_demo` Cookie 的 `Secure` 属性，确认反向代理已正确传递 `X-Forwarded-Proto` / HTTPS 协议头，然后使用新会话复测。
</details>

<details>
<summary><b><code>sharp</code> 加载失败</b></summary>

在目标机器同账号下重新执行 `npm ci --include=dev --include=optional`，使用 `node -e "require('sharp')"` 验证；不要在 Windows 与 Linux 之间直接复制 `node_modules`。
</details>

<details>
<summary><b>迁移或备份脚本提示不支持 <code>node:sqlite</code></b></summary>

当前 Node.js 版本缺少内置 `node:sqlite`，请升级到 Node.js 24.x 后重试。
</details>

<details>
<summary><b>AI 功能无响应但服务正常</b></summary>

确认 `.env.local` 中 `ZHIPU_API_KEY` / `DASHSCOPE_API_KEY` 已填写并重启服务；未配置时系统按设计降级为本地规则与离线向量。
</details>

---

## Roadmap

- [ ] 接入校园统一身份认证，细化学生 / 管理员 / 巡查员权限模型
- [ ] 提供 Docker 镜像与 CI 工作流（自动执行类型检查、测试与构建）
- [ ] 扩展消息通知渠道（如微信服务号、短信、企业 IM）
- [ ] 支持多校区、多楼栋的停放区配置管理与报表导出
- [ ] 补充界面截图、在线演示视频与常见使用场景 GIF
- [ ] 完善多语言与无障碍体验

> 欢迎通过 Issue 讨论需求或认领任务，也欢迎直接提交 Pull Request。

---

## 贡献指南

1. **先搜索 Issue**：提交新问题前请先确认是否已有相同讨论；Bug 反馈请附复现步骤、期望行为与环境信息。
2. **保持改动聚焦**：一个 PR 尽量只解决一个问题，避免夹带无关重构；涉及页面或接口变更时同步更新文档。
3. **遵守项目规范**：阅读 [AGENTS.md](AGENTS.md) 中的业务红线、隐私要求与文案约定，不提交任何真实密钥或个人数据。
4. **本地自检**：提交前确保通过 `typecheck`、`lint`、`build` 与相关测试脚本。
5. **清晰的提交信息**：Commit message 说明「改了什么、为什么改」，便于审查与回溯。

```bash
git checkout -b feat/your-feature
# 开发并自测
git commit -m "feat: 简明描述改动内容与原因"
# 推送并创建 Pull Request
```

---

## 开源许可

本仓库当前尚未附带 `LICENSE` 许可证文件，默认保留所有权利。如团队计划正式对外开源，建议补充 MIT 或 Apache-2.0 等许可证文件，并更新本 README 顶部的 License 徽章与本节说明。

---

## 致谢与相关文档

**开发团队**：软实251 陈梁（队长）、王泽楷、易晨凯

**项目文档**：

- [docs/HANDOFF.md](docs/HANDOFF.md)：下一会话交接手册（当前状态、已知问题、下一步清单）
- [AGENTS.md](AGENTS.md)：项目定位、业务安全红线与工程门禁
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)：系统架构、数据层、业务规则与 AI 接入说明
- [docs/API.md](docs/API.md)：当前 API 分组、鉴权、白名单与兼容接口
- [docs/TESTING.md](docs/TESTING.md)：测试体系、命令与新增测试约定
- [docs/UI_GUIDELINES.md](docs/UI_GUIDELINES.md)：深色主题 Token、组件与移动端 UI 规范
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)：部署、备份恢复与上线验收手册
- [BACKEND_HANDOFF.md](BACKEND_HANDOFF.md)：后端接口与存储速查
- [docs/README.md](docs/README.md)：文档索引与 legacy 旧文档说明

**致谢**：感谢 Next.js、React、Tailwind CSS、SQLite、sharp、qrcode、jsqr 等开源项目，以及智谱开放平台与阿里云百炼提供的模型能力。

---

<div align="center">

如果这个项目对你有帮助，欢迎点亮一个 Star 支持我们继续完善。

[⬆ 回到顶部](#骑迹--ptu-校园自行车管理平台)

</div>
