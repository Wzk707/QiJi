# 骑迹 · PTU 校园自行车管理平台

**PTU 校园自行车登记、停放治理、扫码挪车与迁移查询服务平台**  
参赛队伍：**软实251 陈梁（队长）、王泽楷、易晨凯**  
公网演示：[https://zx.xcxcl.top](https://zx.xcxcl.top)

---

## 项目简介

「骑迹」面向高校日常校园自行车治理痛点（乱停联系不到人、被集中挪车不知去向、僵尸车占棚难合规清理、巡查缺少数据依据），在不依赖昂贵地磁或硬件改造的前提下，打通学生与校方保卫处的轻量化闭环协作：

- **首页概览与真实扫码挪车（`/`）**：展示车辆登记数、待处理违停、僵尸车台账与最新迁移公告；学生端内置**相机全屏取景与相册选图扫码挪车**（优先原生识别 + 后台线程 `jsqr` 解码，仅放行本站车辆链接），保护车主隐私的同时即时发起挪车提醒。
- **车辆电子身份证与二维码贴纸（`/archive`、`/bikes/[id]`）**：学生登记私家自行车生成专属二维码贴纸（私密车架号绝不公开，扫码公开页仅展示外观与挪车入口）；车主一键「我已挪走」即可一对一关闭关联违停工单。
- **违停治理与僵尸车清理（`/bikes`）**：支持极简随手拍上报；管理员可合并同地点重复工单以统一反馈进度，核实登记车辆后定向发送挪车提醒（`pending → notified → resolved`）；僵尸车严格遵循单向四阶段合规流程（`reported → public_notice → impounded → cleared`，约束 7 天公示期与提前暂存规则）。
- **车辆迁移公告与照片查车（`/moves`、`/moves/[id]`）**：管理员按批次发布集中迁移前后现场照片及暂存去向；学生可按校区、地点、日期或**上传爱车照片**快速检索相似现场，按现场规定自行取车。
- **双视角小智助手（`/agent`）**：
  - **学生视角**：一键查询挪车提醒、车辆迁移去向、违停上报进度与停放点动态，支持在对话卡片内直接确认「我已挪走」。
  - **管理员视角**：一键生成今日治理简报、违停热点、疑似重复工单与可复制汇总报告。
- **管理工作台、治理看板与月报导出（`/manage`、`/stats`、`/me`）**：提供按月筛选分页的车辆动态历程、巡查领取反馈、违停高发点位、违停结案率与挪车响应率（零样本显示 `—`），支持**浏览器直出 A4 治理月报 PDF** 及微信端页内预览与可复制链接。

---

## 技术栈

- **前端 / 全栈框架**：Next.js `^16.5.3`（App Router + Turbopack）、React `^19.2.0`、TypeScript `^5.9.0`、Tailwind CSS `^4.3.5`
- **视觉与交互**：暖纸校园志设计语言（暖象牙纸白 `#FAF8F5` + 森林墨绿 `#1E4D3B` + 陶土暖橙 `#C85A1E`），移动端优先并兼顾桌面/投影浏览
- **二维码与图像处理**：`qrcode 1.5.4`（电子车证二维码生成）、`jsqr 1.4.0`（后台线程扫码解码兜底）、`sharp 0.35.6`（图片压缩处理）
- **数据持久化与一致性**：Node.js `>= 20.9`（验证版本 `v24.14.1`）、原生 SQLite 3 WAL 事务引擎（Schema v8，幂等键与租约 Fencing、事务型 Outbox、安全迁移校验、在线热备 `VACUUM INTO`）/ JSON 文件双引擎
- **AI 服务（纯服务端代理调用，前端零密钥暴露）**：
  - 阿里云百炼 `tongyi-embedding-vision-flash`（768 维跨模态向量检索 + 离线降级兜底）
  - 智谱开放平台 `glm-4v-flash` / `glm-4-flash`（视觉辅助与小智服务问答）

---

## 安全与隐私设计

- **密钥零暴露**：所有第三方 API Key 与管理员令牌均通过 `server-only` 仅在服务端读取，绝不加 `NEXT_PUBLIC_` 前缀，绝不进入 Git 历史或前端构建产物。
- **字段级隐私白名单**：公开接口（`/api/bikes/[id]`、`/api/violations`、`/api/zombies`、`/api/relocations`）严格剥离车架号、联系方式、隐藏特征、上报人会话标识与向量字段；业务表中的用户身份与原始会话 Cookie 通过 SHA-256 哈希解耦。
- **演示/正式双模式鉴权**：默认演示模式（`CAMPUS_DEMO_MODE=true`）方便答辩切换学生与管理员视角；正式模式（`CAMPUS_DEMO_MODE=false`）下，管理接口与治理看板均强制校验服务端 `CAMPUS_ADMIN_TOKEN`（`timingSafeEqual`）。

---

## 本地启动步骤

### 1. 安装依赖

```bash
npm ci
```

### 2. 配置环境变量（可选，不配置也可离线降级运行）

复制 `.env.example` 为 `.env.local`，按需填入个人申请的环境变量（**禁止提交 `.env.local` 或共用密钥**）：

| 变量名 | 说明 |
| :--- | :--- |
| `ZHIPU_API_KEY` | 智谱开放平台 API Key（仅服务端） |
| `DASHSCOPE_API_KEY` | 阿里云百炼 API Key（768 维跨模态向量检索，仅服务端） |
| `AI_BASE_URL` | 可选，默认 `https://open.bigmodel.cn/api/paas/v4` |
| `AI_VISION_MODEL` | 可选，默认 `glm-4v-flash` |
| `AI_TEXT_MODEL` | 可选，默认 `glm-4-flash` |
| `CAMPUS_DEMO_MODE` | 可选，默认 `true`（演示视角切换）；设为 `false` 进入正式服务端鉴权模式 |
| `CAMPUS_ADMIN_TOKEN` | 可选，正式模式下的管理员鉴权令牌（仅服务端） |
| `CAMPUS_RESET_TOKEN` | 可选，演示数据重置校验令牌（仅服务端） |
| `CAMPUS_STORAGE_ENGINE` | 可选，存储引擎：`sqlite`（推荐 WAL 事务模式）或 `json` |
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

访问 `http://localhost:3000`。

---

## 工程门禁与常用脚本

```bash
npm run typecheck                           # TypeScript 类型检查
npm run lint                                # ESLint 检查
npm run build                               # Next.js 生产构建
npm run test:api                            # 核心治理业务、权限与无 Key 降级回归测试
npm run test:enterprise                     # SQLite WAL / 并发幂等 / 租约 / 安全迁移 / 热备自测
npm run eval:ai                             # 跨模态检索离线基准评估
npm run demo:rehearse                       # 独立答辩流程演练脚本
npm run db:migrate                          # JSON → SQLite 迁移与深校验
npm run db:backup                           # 在线热备（VACUUM INTO）与离线恢复
npm run check:deploy                        # 上线前环境与向量覆盖自检
npm run verify:live -- https://zx.xcxcl.top # 公网只读验收（16 项）
npm run package:source                      # 生成不含密钥与运行数据的干净源码包
```

---

## 相关文档

- [AGENTS.md](AGENTS.md)：当前项目定位、业务安全红线与工程门禁规范
- [docs/阿里云部署与更新指南.md](docs/阿里云部署与更新指南.md)：阿里云 ECS 部署、热备与日常更新手册
- [docs/企业级架构设计与改造方案.md](docs/企业级架构设计与改造方案.md)：数据一致性、迁移与灾备设计参考
