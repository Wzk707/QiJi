import { normalizeText } from "@/lib/db/item-text";
import type { ItemCategory } from "@/types/api";

interface VehicleKind {
  name: string;
  category: ItemCategory;
  aliases: readonly string[];
  hint: string;
}

const kinds: VehicleKind[] = [
  {
    name: "山地车",
    category: "自行车",
    aliases: ["捷安特", "美利达", "喜德盛", "迪卡侬", "崔克", "闪电", "山地车", "变速车", "giant", "merida", "xds"],
    hint: "建议记录车架号后四位、车座底部贴纸或车把内侧改装划痕，请勿公开完整车架号。",
  },
  {
    name: "公路车",
    category: "自行车",
    aliases: ["公路车", "弯把车", "死飞", "竞速车"],
    hint: "建议记录车架号后四位、把带缠绕细节或隐藏编号位置。",
  },
  {
    name: "折叠自行车",
    category: "自行车",
    aliases: ["折叠自行车", "折叠单车", "折叠车", "大行", "永久", "凤凰", "通勤车", "自行车", "单车", "脚踏车"],
    hint: "建议记录车架号后四位、折叠扣磨损细节或锁具钥匙特征。",
  },
  {
    name: "电动车",
    category: "电动车",
    aliases: ["雅迪", "爱玛", "台铃", "小牛", "九号电动", "绿源", "新日", "小刀", "电动自行车", "电动车", "电瓶车", "小电驴", "电摩"],
    hint: "建议记录车架号后四位、座桶内部标记、充电口特征或购车凭证编号。",
  },
  {
    name: "电动滑板车",
    category: "滑板车",
    aliases: ["电动滑板车", "小米滑板车", "九号滑板车", "滑板车"],
    hint: "建议记录踏板底部编号后四位、折叠杆内侧磨损或充电盖细节。",
  },
  {
    name: "平衡车",
    category: "平衡车",
    aliases: ["电动平衡车", "九号平衡车", "平衡车", "扭扭车"],
    hint: "建议记录机身底部序列号后四位、脚垫内侧划痕或购车凭证特征。",
  },
];

const colors: Array<[string, RegExp]> = [
  ["黑色", /黑色|哑光黑|深黑|黑车|黑款|黑(?=色|捷安特|美利达|雅迪|爱玛|山地|公路|电动|滑板|平衡)/u],
  ["白色", /米白|奶白|珍珠白|纯白|白色|白车|白款|白(?=色|捷安特|美利达|雅迪|爱玛|山地|公路|电动|滑板|平衡)/u],
  ["蓝色", /深蓝|浅蓝|藏蓝|天蓝|湖蓝|蓝色|蓝车|蓝的/u],
  ["绿色", /墨绿|军绿|薄荷绿|绿色|绿车|绿的/u],
  ["红色", /深红|酒红|暗红|红色|红车|红的/u],
  ["黄色", /鹅黄|亮黄|米黄|黄色|黄车|黄的/u],
  ["灰色", /深灰|浅灰|水泥灰|钛灰|灰色|灰车|灰的/u],
  ["银色", /银色|银灰|金属银/u],
  ["粉色", /粉红|樱花粉|粉色|粉的/u],
  ["橙色", /橙色|橘色|活力橙/u],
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
