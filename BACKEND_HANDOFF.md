# 智寻校园后端交接清单

## 本地启动

在项目根目录使用 Node.js 20.9 或更新版本运行以下命令。

```powershell
npm ci
npm run dev
```

打开 [本地物品广场](http://localhost:3000/) 或 [物品列表接口](http://localhost:3000/api/items)。首次读取会生成 18 条校园模拟记录，包含雨伞、蓝牙耳机、校园卡套、保温杯、活页本、帽子和钥匙等可配对记录。预置记录的 `isDemo` 为 `true`。请在公开演示中使用模拟联系方式和测试图片。

[发布物品页](http://localhost:3000/publish) 支持上传照片并填写 AI 草稿。点击「林庐 / 渭庄」或「东区」地图地标可自动填写地点类别，也可以从地标列表选择或手填位置。地图记录用于标注物品遗失或拾到地点，拾主可另填交接地点。

## 环境变量

可将 [.env.example](.env.example) 复制为 `.env.local`。无 Key 时可直接运行。

| 变量 | 用途 |
| --- | --- |
| `ZHIPU_API_KEY` | 智谱 API Key。留空时全部 AI 功能走本地规则。 |
| `AI_BASE_URL` | OpenAI 兼容基础地址，默认为智谱 v4 地址。也可填写完整的 `/chat/completions` 地址。 |
| `AI_VISION_MODEL` | 图片识别模型，默认 `glm-4v-flash`。 |
| `AI_TEXT_MODEL` | 文本模型，默认 `glm-4-flash`。 |
| `CAMPUS_DATA_FILE` | 可选的 JSON 路径。默认使用 `data/campus.json`，Vercel 默认使用实例临时目录。 |

文本模型调用最多等待 4 秒，图片识别最多等待 8 秒。无 Key、超时、请求失败、响应格式异常均走本地规则，并返回 `usedMock: true`。仅有图片时，离线模式会返回可编辑草稿。有描述时会提取名称、颜色和标签。按智谱账号实际支持的模型调整模型名。如果配置的视觉模型拒绝 Base64 Data URL，可选用明确支持该格式的模型。 [智谱对话补全接口](https://docs.bigmodel.cn/api-reference/模型-api/对话补全)

磁盘不可用时自动转为当前进程的内存存储。实例临时文件和进程内存会随实例重启而丢失，也不会跨实例共享。需要保存公开演示期间的写入时，使用单实例及可写持久卷。

## 已完成接口

| 方法与路径 | 前端接入要点 |
| --- | --- |
| `GET /api/items` | 可传 `type`、`location`、`category`、`status`、`q`，省略参数表示不限。 |
| `POST /api/items` | 发布后返回公开 `item`，HTTP 201。 |
| `GET /api/items/[id]` | 返回公开详情，`canVerify` 标明是否配置核验线索，结合 `status` 决定是否显示认领按钮。 |
| `PATCH /api/items/[id]` | 状态按 `open → verifying → resolved` 推进，`verifying → open` 可退回。确认或退回会同步更新待处理申请。 |
| `POST /api/claims` | 自动核验传 `itemId`、演示名称 `claimantName` 和 `answers`。人工复核改传 `method: "manual"` 和 `evidence`。新建返回 201，当前申请人的已有待审记录返回 200。 |
| `GET /api/claims?itemId=…` | 查询指定物品的认领记录，按最新提交顺序返回。拾主或管理员演示视角可查看人工补充说明。 |
| `GET /api/claims/[id]` | 读取认领回执状态，回执内容不包含人工说明或联系方式。 |
| `PATCH /api/claims/[id]` | 拾主或管理员演示视角传 `{ action: "confirm" }` 确认现场交接，或传 `{ action: "reject" }` 退回一条申请。 |
| `GET /api/stats` | `resolveRate` 为 0–1，分布按枚举键返回数量，`averageMatchDurationMs` 单位为毫秒。 |
| `POST /api/admin/reset` | 发送 `x-demo-role: admin`，无需请求体。恢复 18 条预置记录，并清空发布修改和认领记录。 |
| `POST /api/ai/analyze-image` | 支持 `description` 或 `imageBase64`，也可同时传。图片可传裸 Base64 或 Data URL。 |
| `POST /api/ai/match` | 传 `itemId`，获取最多 5 条反方向候选。分数为 0–100 的整数，候选不足时返回实际数量。 |
| `POST /api/ai/verify` | 先传 `{ action: "generate", itemId }`，再传 `{ action: "check", itemId, answers }`。通过后解锁已填写的联系方式，提交认领后物品进入 `verifying`。 |

请求和响应以 [共享 TypeScript 契约](src/types/api.ts) 和 [开发与接口文档](docs/开发与接口文档.md) 为准。业务错误读取 `error.message`。`x-demo-role` 是公开演示的角色标识。

## 答辩联调

1. 在广场搜索「昨天在图书馆丢的黑色伞」。打开「遗失黑色自动折叠伞」，匹配结果应包含「黑色折叠晴雨伞」。
2. 在 `demo-found-umbrella` 发起核验。先用错误答案体验不解锁，再用模拟答案 `红色五角星贴纸` 体验通过。
3. 表单沿用刚才的答案提交认领。切换到拾主视角后，在该条待处理申请上确认交接。
4. 打开「米白色棒球帽」，用「米白色」答题可体验公开信息提示。若记得刺绣的位置和样子，可补充后重试；如果记不清，点「申请人工复核」，说明丢失时间、地点或其他可辨认的细节。切到拾主视角，可查看说明并确认当面交接或退回。请使用模拟说明，避免填写证件号、个人联系方式等信息。
5. 用统计接口检查已找回数量，再用管理员重置接口恢复演示数据。核验判定一直在服务端执行，模型只参与题目措辞和反馈选取。隐藏答案、核验作答、人工说明和联系方式不发给模型。

```powershell
npx tsc --noEmit
npm run lint
npm run build
npm run test:api
```

自测会临时启动生产服务并使用独立数据文件，覆盖发布、详情、筛选、认领、统计、重置及三类 AI 的无 Key 兜底。

## 交付源码包

提交最终代码后，在项目根目录运行 `npm run package:source`。ZIP 生成在项目目录的上一级，文件名带当前提交编号。命令打包已提交的文件，并检查本地环境配置、运行数据和已知智谱密钥，生成的源码包只附带密钥栏留空的 `.env.example`。老师可直接启动无 Key 演示。
