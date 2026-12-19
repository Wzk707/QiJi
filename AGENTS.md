# AGENTS.md — 智寻校园协同开发规范

> 本文件为 **Antigravity（前端负责人）** 与 **Codex（后端负责人）** 的共享上下文与协同开发契约。在编写或修改任何代码前，请先阅读本文件与 `docs/` 下文档。

---

## 1. 项目基本信息
- **作品名称**：智寻校园——校园失物招领服务平台
- **竞赛**：莆田学院计算机与大数据学院首届 AI+ 软件开发创新竞赛（主题：`AI+校园服务`）
- **团队**：陈梁（队长）、王泽楷、易晨凯
- **交付截止**：2026 年 12 月 26 日（源码压缩包 + 5 分钟以内演示视频 + 作品说明文档 + 现场可访问公网 URL）

---

## 2. 技术栈约定
- **框架**：Next.js (App Router) + TypeScript + Tailwind CSS（前后端一体）
- **数据持久化**：轻量本地存储（JSON / SQLite，兼顾本地零配置运行与云端部署容错）
- **AI 接口**：智谱开放平台 `GLM-4V-Flash`（免费多模态看图）及兼容 OpenAI 格式的文本接口
  - 通过 `.env` 配置：`ZHIPU_API_KEY`、`AI_BASE_URL`、`AI_VISION_MODEL`、`AI_TEXT_MODEL`
  - **强制降级要求**：未配置 Key、网络超时或接口异常时，必须自动降级为本地高质量 Mock 逻辑，绝不允许阻断演示流程。

---

## 3. 目录分工与修改边界（严禁越界）

### 前端边界（Antigravity 负责）
- `src/app/**/page.tsx`
- `src/app/layout.tsx`、`src/app/globals.css`
- `src/components/**`
- `src/lib/api-client.ts`
- **职责**：UI 页面、交互状态、演示身份切换（失主/拾主/管理员）、前后端联调、浏览器实测与部署上线。

### 后端边界（Codex 负责）
- `src/app/api/**`
- `src/lib/db/**`
- `src/lib/ai/**`
- `src/types/api.ts`（前后端共享接口契约，修改前须双方对齐）
- **职责**：数据模型、模拟数据预置（15~20 条）、业务 CRUD API、AI 识图/匹配/防冒领核验接口及降级策略。

### 文档与工程目录
- `docs/**`、`README.md`、`.env.example`、`AGENTS.md`

---

## 4. 协同工作流规则
1. **契约先行**：所有前后端请求与响应必须严格遵守 `src/types/api.ts` 与 `docs/开发与接口文档.md`。
2. **禁止并发改同一批文件**：每次完成一个独立模块后运行基础检查（如 `npm run lint` / `npx tsc --noEmit`）并 `git commit` 存档，再交由另一方接手或做交叉 Code Review。
3. **演示优先（Zero-Blocker）**：禁止出现未捕获异常导致页面白屏或接口返回 500；所有关键交互必须支持一键体验与清晰反馈。
4. **隐私与安全**：严禁将真实 API Key、真实个人敏感信息提交到仓库；模拟数据须在文档中明确标注为模拟数据。
