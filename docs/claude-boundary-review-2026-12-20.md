# 边界与体验排查清单（Muse，2026-12-20）

通读 share-poster / campus-agent / my-campus / campus-board / item-claim / item-card / publish-item 后整理，交 Antigravity 统一修复打磨。已确认无问题的项也列出，避免重复排查。

## 高优先级（演示可能翻车）

1. **海报图片加载失败时布局塌陷**（share-poster.tsx renderPoster）：有 imageUrl 但 decode 失败（跨域/失效链接）时 catch 只 cursorY += 8，但画布高度按有图 1040 计算，底部出现约 340px 大片空白。建议：失败时按无图布局重排，或画占位区。
2. **海报标题 2 行与卡片重叠**：标题 wrapText 最多 2 行（y=132 起，行高 46，第二行到约 178），白色卡片 cardTop=178，第二行文字会贴/压卡片上沿。超长标题（上限 90 字）必现。建议标题区下移或卡片下移。
3. **海报无图时长描述+标签可能压页脚**：无图高度 820，meta 区后 cursorY≈420，描述 3 行约 +120，标签行再占位，footerY=680。描述满 3 行+标签时接近页脚分隔线，需实测 1000 字描述截断后是否重叠。
4. **小智输入框 readOnly 而非 disabled**（campus-agent.tsx）：等待回复时键盘仍可弹起，手机端遮挡对话；且 send 失败恢复 text 后焦点丢失。建议等待时保持焦点或完成后自动 focus。
5. **认领答题自动聚焦弹键盘**（item-claim.tsx useEffect focus）：手机端每题自动弹键盘遮挡题目与进度，答辩演示用手机时体验差。建议仅桌面端自动聚焦，或聚焦时 scrollIntoView。

## 中优先级（体验/一致性）

6. **物品卡片标题无行数上限**（item-card.tsx）：90 字标题在卡片里全展开，同排卡片高度参差。建议 line-clamp-2。描述已 line-clamp-2，标签只显示 3 个，地点 wrap-break-word，均 OK。
7. **海报 meta 值单行截断**：formatItemLocation 带 locationDetail 时（如「东区环境与生物工程学院 · 二楼饮水机旁」）在半宽卡片里被截成省略号，关键地点信息丢失。建议地点项独占一行或允许 2 行。
8. **海报下载文件名含特殊字符**：item.title 直接拼文件名，标题含 / \\ : * ? 等字符时下载失败或被浏览器改名。建议 sanitize。
9. **小智历史对话无限增长**：conversations 存 localStorage 无上限，长期使用可能超 5MB 导致 saveHistory 静默走 memoryHistory，刷新即丢。建议保留最近 20 条。
10. **my-campus 轮询 5 秒全量刷新**：列表重排时用户正要点删除确认，按钮位置可能跳动；confirmDeleteId 在刷新后保留但条目可能已变。建议刷新时若有确认态暂停重排或保留滚动位置。
11. **campus-board 筛选 draft 与 query 不同步**：地标快筛点击后 draft 同步了，但类型分段切换不更新 draft.type，之后点「应用筛选」search() 用 query.type 覆盖，行为正确但 draft 状态不一致，后续改动易踩坑。建议统一。
12. **海报复制文案失败无反馈**：clipboard 失败 catch 静默，用户以为复制成功。建议失败时提示手动复制。item-claim 复制联系方式同理。

## 已确认无问题（不用再查）

- 发布/认领/小智发送均有 inFlight 防重入 + busy 禁用，连点不会重复创建。
- my-campus 复核/删除有 busyId 互斥 + 二次确认。
- campus-board 请求有 AbortController，快速切换筛选不会旧结果覆盖新结果；空结果有「查看全部」兜底。
- 小智监控轮询有 checking/missing/hidden 三重 guard，404 后停止并提示。
- 海报 wrapText 有 maxLines 截断加省略号，标签超宽自动停止绘制，URL 截断 54 字符。
- 认领流程 busy 时输入禁用，错误有 role=alert，进度条与剩余机会展示完整。
