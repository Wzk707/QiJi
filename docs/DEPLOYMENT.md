# 骑迹 · 部署与运维指南

> 适用于当前 `wzk` 分支。旧文件 `docs/阿里云部署与更新指南.md` 属于上一代项目，步骤仅供参考，**请以本文件与 `scripts/` 实际行为为准**。

## 1. 环境要求

- Linux（建议 Ubuntu 22.04+ / 阿里云 ECS），Node.js **24.x**（最低 `>=20.9`，SQLite 依赖 `node:sqlite`），npm。
- 建议数据目录与代码目录分离，运行账号对数据目录有读写权限。
- 反向代理（Nginx 或宝塔面板）负责 HTTPS 与域名绑定。

## 2. 环境变量

由 `.env.example` 生成 `.env.local` 并设置权限 `600`；**密钥只放服务器环境，禁止提交或写入前端**。

| 变量 | 用途 | 说明 |
| :--- | :--- | :--- |
| `ZHIPU_API_KEY` | 智谱文本/视觉模型 | 不配置时相关 AI 降级 |
| `DASHSCOPE_API_KEY` | 百炼 768 维向量 | 不配置时检索/相似度降级，`embedding:backfill` 需要 |
| `AI_BASE_URL` / `AI_VISION_MODEL` / `AI_TEXT_MODEL` | 智谱接口配置 | 默认 `https://open.bigmodel.cn/api/paas/v4`、`glm-4v-flash`、`glm-4-flash` |
| `CAMPUS_DEMO_MODE` | 演示/正式模式 | 仅 `false` 为正式模式；正式模式管理员操作需要服务端令牌 |
| `CAMPUS_ADMIN_TOKEN` | 正式模式管理员令牌 | 仅服务端读取，不得加 `NEXT_PUBLIC_` |
| `CAMPUS_RESET_TOKEN` | 重置/管理员凭据兜底 | 配置后启用 `/api/admin/reset` 等 |
| `CAMPUS_STORAGE_ENGINE` | 存储引擎 | `sqlite`（推荐 WAL）或 `json`；`json` 优先级最高 |
| `CAMPUS_SQLITE_FILE` | SQLite 文件路径 | 设置后自动启用 SQLite；默认 `data/campus.sqlite` |
| `CAMPUS_DATA_FILE` | JSON 文件路径 | 默认 `data/campus.json`；`.sqlite/.sqlite3/.db` 后缀也会启用 SQLite |

## 3. 首次部署

```bash
# 以运行账号在项目根执行
npm ci --include=dev --include=optional
npm run build
npm run embedding:backfill   # 可选用：补齐演示向量（需 DASHSCOPE_API_KEY）
npm run check:deploy         # 检查 Node、.env.local、Key 状态、数据目录、向量覆盖
```

### 进程守护（任选其一，仅监听回环地址）

```bash
# PM2 示例
pm2 start npm --name qiji-campus -- start -- --hostname 127.0.0.1 --port 3000
pm2 save
pm2 startup
```

```ini
# systemd 示例：/etc/systemd/system/qiji-campus.service
[Unit]
Description=Qiji Campus Bike Platform
After=network.target

[Service]
Type=simple
User=<run-user>
WorkingDirectory=<app-dir>
Environment=NODE_ENV=production
ExecStart=<app-dir>/node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3000
Restart=always

[Install]
WantedBy=multi-user.target
```

### 反向代理

- 将站点域名转发到 `http://127.0.0.1:3000`。
- 必须传递真实协议头，避免 HTTPS 下 Cookie `Secure` 判断异常：Nginx 使用 `proxy_set_header X-Forwarded-Proto $scheme;`；宝塔 Apache 使用等价 `RequestHeader`。
- 不要缓存 `/api/*`；静态资源按 Next 默认策略即可。

### 上线验收

```bash
curl -fsS http://127.0.0.1:3000/api/health
npm run verify:live -- http://127.0.0.1:3000
npm run verify:live -- https://<你的域名>
```

- `/api/health` 预期 `ok: true`、`storageMode: "file"`；如需 AI，确认 `zhipuConfigured` / `dashscopeConfigured` 为 `true`。
- `verify:live` 执行 16 项只读 GET 检查（健康、公告、items 列表、统计、停放区、僵尸车、页面与 `/publish` 重定向等）；全库向量覆盖不足或空库会失败，按输出定位并补齐后再验。

## 4. 日常更新

```bash
# 1. 备份数据
npm run db:backup -- backup --target data/campus.sqlite --out-dir backups

# 2. 记录当前提交，拉取更新
git rev-parse HEAD
git pull --ff-only origin wzk   # 或对应发布分支

# 3. 安装、构建、自检
npm ci --include=dev --include=optional
npm run build
npm run embedding:backfill      # 如数据/模型有更新
npm run check:deploy

# 4. 重启进程（按实际使用 PM2/systemctl）
pm2 restart qiji-campus

# 5. 只读验收
npm run verify:live -- https://<你的域名>
```

失败回滚：

1. 切回上一个可用提交：`git checkout <previous-commit>` 后重新 `npm ci && npm run build` 并重启。
2. 仅在人工停服确认后恢复数据备份：`npm run db:backup -- restore --offline-confirmed --from backups/<backup-file> --to data/campus.sqlite`（脚本会保留 `.pre-restore.bak` 并清理旧 `-wal/-shm`）。

## 5. 数据备份与迁移

```bash
# JSON → SQLite 迁移与前后的字段/向量深度校验
npm run db:migrate -- --from data/campus.json --to data/campus.sqlite
npm run db:migrate -- --verify-only --from data/campus.json --to data/campus.sqlite

# SQLite 热备（VACUUM INTO + quick_check，同时复制 seed-embeddings.json）
npm run db:backup -- backup --target data/campus.sqlite --out-dir backups

# 离线恢复（必须先停服并确认）
npm run db:backup -- restore --offline-confirmed --from backups/<file> --to data/campus.sqlite
```

- 建议用 cron / systemd timer 每日执行一次 `db:backup`，并保留多份历史备份。
- SQLite 运行中会生成 `data/campus.sqlite-wal`、`data/campus.sqlite-shm`，属于正常数据库文件，勿手工删除。
- 切换引擎（`CAMPUS_STORAGE_ENGINE`）或升级前先备份；JSON 回退时保留原 `data/campus.json`。

## 6. 发布前/后检查清单

- [ ] `.env.local` 权限 `600`，未纳入 Git（`git status` 不出现 `.env.local` / `data/`）。
- [ ] 正式环境设置 `CAMPUS_DEMO_MODE=false` 并配置 `CAMPUS_ADMIN_TOKEN`，避免演示模式暴露管理员入口。
- [ ] `npm run typecheck`、`npm run lint`、`npm test`、`npm run build`、`npm run test:api`、`npm run test:enterprise` 通过。
- [ ] `npm run check:deploy` 与 `npm run verify:live -- <站点>` 通过。
- [ ] 线上抽查 `/`、`/archive`、`/bikes?tab=zombies`（上报已清理与排序）、`/moves`、`/manage`、`/stats` 与移动端悬浮岛显示。
- [ ] 源代码交付打包使用 `npm run package:source`（生成不含密钥与运行数据的 ZIP，检测到密钥/环境文件会中止）。
