# 骑迹 · 文档索引

> 当前仓库：**骑迹 · PTU 校园自行车管理平台**（分支 `wzk`，远端 `https://github.com/Wzk707/QiJi.git`）。  
> 本目录同时保留了上一代项目的旧文档；**当前开发只以下方「当前有效文档」为准**。

## 推荐阅读顺序（下一个会话）

1. [docs/HANDOFF.md](HANDOFF.md)：交接入口，30 秒上手、当前状态、已知技术债、下一步清单。
2. [AGENTS.md](../AGENTS.md)：协作规范、产品红线、工程门禁（任何修改前必读）。
3. [docs/UI_GUIDELINES.md](UI_GUIDELINES.md)：深色主题 Token、页面头部、顶栏切换、悬浮岛、`ConfirmDialog`、各页面约束。
4. [docs/TESTING.md](TESTING.md)：Vitest / Playwright / API 冒烟 / 企业级自测与脚本命令。
5. [docs/ARCHITECTURE.md](ARCHITECTURE.md)：架构、存储与 Schema、业务规则、AI 接入、模块索引。
6. [docs/API.md](API.md)：当前接口分组、鉴权、错误格式、白名单与已停用接口。
7. [docs/DEPLOYMENT.md](DEPLOYMENT.md)：部署、环境变量、进程守护、备份恢复与上线验收。
8. [BACKEND_HANDOFF.md](../BACKEND_HANDOFF.md)：后端交接速查（重写版）。

## 当前有效文档一览

| 文档 | 内容 | 维护提示 |
| :--- | :--- | :--- |
| [../README.md](../README.md) | 开源项目主页：功能、技术栈、架构图、快速开始、脚本、部署概览 | 改脚本/环境/功能时同步 |
| [../AGENTS.md](../AGENTS.md) | 团队协作契约、业务与安全红线、工程门禁 | 改研发流程/红线时同步 |
| [HANDOFF.md](HANDOFF.md) | 交接总入口：现状、最近完成、关键文件、已知问题、下一步 | 每次会话结束前更新「完成内容/技术债」 |
| [ARCHITECTURE.md](ARCHITECTURE.md) | 系统架构、数据层、状态机、AI、横切能力 | 改数据/业务/AI 时同步 |
| [API.md](API.md) | 接口分组、鉴权、校验、白名单、兼容接口 | 改 `src/app/api` 时同步 |
| [TESTING.md](TESTING.md) | 测试框架与命令、Playwright 注意事项、覆盖清单、新增测试约定 | 增删测试/脚本时同步 |
| [UI_GUIDELINES.md](UI_GUIDELINES.md) | 颜色 Token、排版、组件、页面与移动端规范、严禁事项 | 改 `globals.css`/组件时同步 |
| [DEPLOYMENT.md](DEPLOYMENT.md) | 首次部署、更新回滚、反向代理、备份恢复、验收清单 | 改部署脚本/环境变量时同步 |
| [../BACKEND_HANDOFF.md](../BACKEND_HANDOFF.md) | 后端速查（存储/鉴权/业务规则/脚本） | 与 ARCHITECTURE/API 保持一致 |

## 上代项目遗留文档（仅保留历史，不准确）

以下文件来自旧项目，描述的是旧数据模型、旧接口、旧页面与旧部署流程，**不要作为当前实现依据**；其中部分接口已删除或返回 410，部分页面已重定向：

- [api-contract.md](api-contract.md)：旧接口契约（已过时；当前见 [API.md](API.md)）
- [handoff-architecture.md](handoff-architecture.md)：旧架构交接（已过时；当前见 [ARCHITECTURE.md](ARCHITECTURE.md)）
- [handoff-rules.md](handoff-rules.md)：旧项目重构规则（已过时）
- [需求文档.md](需求文档.md)、[开发与接口文档.md](开发与接口文档.md)、[企业级架构设计与改造方案.md](企业级架构设计与改造方案.md)、[改造报告与答辩技术亮点.md](改造报告与答辩技术亮点.md)、[演示动线与团队分工.md](演示动线与团队分工.md)：旧项目需求/设计/汇报文档
- [阿里云部署与更新指南.md](阿里云部署与更新指南.md)：旧部署手册（部分通用步骤可参考；当前见 [DEPLOYMENT.md](DEPLOYMENT.md)）
- [claude-acceptance-fixes-2026-12-21.md](claude-acceptance-fixes-2026-12-21.md)、[claude-acceptance-fixes-round3-2026-12-21.md](claude-acceptance-fixes-round3-2026-12-21.md)、[claude-boundary-review-2026-12-20.md](claude-boundary-review-2026-12-20.md)：旧项目阶段验收记录

> 后续如清理旧文档，请同步检查 `README.md`、`AGENTS.md` 及其他文档中的链接，避免出现死链。

## 文档维护约定

- 新功能/改接口：同步更新对应的 `API.md`、`ARCHITECTURE.md`、`UI_GUIDELINES.md`、`TESTING.md` 与 `HANDOFF.md`。
- 不在文档中写入真实密钥、`.env.local` 内容、个人敏感数据或线上运行数据库内容。
- 网页文案保持 `PTU` 命名，不出现学校全称与项目禁用旧词；当前有效文档也应尽量保持同样口径。
