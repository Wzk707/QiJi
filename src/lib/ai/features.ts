import { normalizeText } from "@/lib/db/item-text";
import type { ItemCategory } from "@/types/api";

interface ItemKind {
  name: string;
  category: ItemCategory;
  aliases: readonly string[];
  hint: string;
}

const kinds: ItemKind[] = [
  { name: "蓝牙耳机", category: "电子数码", aliases: ["蓝牙耳机", "无线耳机", "耳机盒", "耳机壳", "耳机", "airpods", "耳麦"], hint: "建议记录充电盒内侧的标记或耳机一侧的细小划痕。" },
  { name: "U盘", category: "电子数码", aliases: ["u盘", "闪存盘", "优盘", "移动硬盘"], hint: "建议记录外壳内侧的标记或盖帽上的小划痕，避免使用盘内文件作为核验线索。" },
  { name: "充电宝", category: "电子数码", aliases: ["充电宝", "移动电源", "充电器", "充电线", "数据线"], hint: "建议记录外壳背面的贴纸或插口旁的标记。" },
  { name: "手机", category: "电子数码", aliases: ["手机", "iphone", "智能手机"], hint: "建议记录手机壳内侧的非敏感标记。" },
  { name: "平板电脑", category: "电子数码", aliases: ["平板电脑", "笔记本电脑", "平板", "ipad", "电脑", "手写笔", "鼠标"], hint: "建议记录保护套内侧图案或机身贴纸细节，避免填写开机密码。" },
  { name: "手表手环", category: "电子数码", aliases: ["智能手表", "苹果手表", "手表", "运动手环", "手环"], hint: "建议记录表带内侧磨损或表盘壁纸特征。" },
  { name: "校园卡套", category: "证件卡包", aliases: ["校园卡套", "校园卡", "一卡通", "学生证", "校卡", "门禁卡", "饭卡"], hint: "建议记录卡套夹层的贴纸或挂绳花纹，避免填写卡号和姓名。" },
  { name: "证件", category: "证件卡包", aliases: ["身份证", "银行卡", "社保卡", "驾照", "证件"], hint: "建议记录证件套特征或遗失具体位置，严禁公开证件号。" },
  { name: "钱包", category: "证件卡包", aliases: ["钱包", "卡包", "卡夹", "证件套"], hint: "建议记录内衬花纹或夹层摆放特征。" },
  { name: "雨伞", category: "生活用品", aliases: ["晴雨伞", "折叠伞", "雨伞", "遮阳伞", "长柄伞", "伞"], hint: "建议记录伞柄内侧的刻字、贴纸图案或磨损位置。" },
  { name: "水杯", category: "生活用品", aliases: ["保温杯", "水杯", "水壶", "杯子", "随行杯"], hint: "建议记录杯底、杯盖内侧或杯套里面的独特标记。" },
  { name: "背包", category: "生活用品", aliases: ["双肩包", "帆布包", "手提袋", "书包", "背包"], hint: "建议记录内袋里的非隐私小物件或拉链挂饰。" },
  { name: "运动器材", category: "生活用品", aliases: ["羽毛球拍", "乒乓球拍", "网球拍", "篮球", "足球", "球拍", "跳绳"], hint: "建议记录手胶颜色、拍框磨损或球面标记。" },
  { name: "笔记本", category: "书籍文具", aliases: ["笔记本", "活页本", "记事本", "本子"], hint: "建议记录封底内侧图案或书签样式，避免填写个人笔记内容。" },
  { name: "笔袋", category: "书籍文具", aliases: ["笔袋", "文具袋", "铅笔盒"], hint: "建议记录夹层的图案或拉链内侧的标签。" },
  { name: "书本", category: "书籍文具", aliases: ["教材", "课本", "书本", "书籍", "小说", "书"], hint: "建议记录书签图案或扉页不起眼的标记。" },
  { name: "棒球帽", category: "衣物饰品", aliases: ["棒球帽", "鸭舌帽", "帽子", "遮阳帽"], hint: "建议记录帽檐内侧的刺绣或扣带细节。" },
  { name: "眼镜", category: "衣物饰品", aliases: ["眼镜", "近视镜", "镜架", "墨镜", "眼镜盒"], hint: "建议记录镜腿内侧的标记或镜盒内衬图案。" },
  { name: "围巾", category: "衣物饰品", aliases: ["围巾", "围脖"], hint: "建议记录标签内侧或边角的针织标记。" },
  { name: "衣物", category: "衣物饰品", aliases: ["羽绒服", "冲锋衣", "防晒衣", "外套", "卫衣", "衣服"], hint: "建议记录领标尺码、内袋物件或袖口特征。" },
  { name: "钥匙", category: "其他", aliases: ["钥匙串", "钥匙", "钥匙扣"], hint: "建议记录钥匙数量或钥匙圈挂件图案，避免填写地址。" },
];

const colors: Array<[string, RegExp]> = [
  ["黑色", /黑色|深黑|黑伞|黑的|黑款|(?:哑光)?黑(?=色|伞|杯|帽)/u],
  ["白色", /米白|奶白|纯白|白色|白的|白款|白(?=帽|耳机|杯)/u],
  ["蓝色", /深蓝|浅蓝|藏蓝|天蓝|蓝色|蓝的/gu],
  ["绿色", /墨绿|军绿|绿色|绿的/gu],
  ["红色", /深红|酒红|红色|红的/gu],
  ["黄色", /鹅黄|米黄|黄色|黄的/gu],
  ["紫色", /浅紫|深紫|紫色|紫的/gu],
  ["灰色", /灰色|深灰|浅灰|灰的/gu],
  ["粉色", /粉红|粉色|粉的/gu],
  ["橙色", /橙色|橘色|橙的/gu],
  ["银色", /银色|银灰/gu],
  ["透明", /透明|半透明/gu],
];

export function itemKind(text: string) {
  const value = normalizeText(text);
  return kinds.flatMap((kind) => kind.aliases.map((alias) => ({ kind, alias, index: value.indexOf(alias) })))
    .filter(({ index }) => index >= 0)
    .sort((a, b) => b.alias.length - a.alias.length || a.index - b.index)[0];
}

export function itemColor(text: string): string {
  const value = colors.map(([color, pattern]) => ({ color, index: text.search(pattern) }))
    .filter(({ index }) => index >= 0)
    .sort((a, b) => a.index - b.index)[0];
  return value?.color ?? "";
}
