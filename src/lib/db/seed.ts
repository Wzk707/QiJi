import type { CampusLocation, CampusPlaceId, ItemCategory, ItemStatus, PostType, StoredItem } from "@/types/api";

interface SeedPost {
  id: string;
  type: PostType;
  title: string;
  category: ItemCategory;
  location: CampusLocation;
  campusPlaceId?: CampusPlaceId;
  color: string;
  tags: string[];
  description: string;
  imageUrl?: string;
  hoursAgo: number;
  status?: ItemStatus;
  matchedAfterHours?: number;
  secretHint?: string;
  privatePlace?: string;
  privateTime?: string;
}

const posts: SeedPost[] = [
  { id: "found-umbrella", type: "found", title: "黑色折叠晴雨伞", category: "生活用品", location: "图书馆", campusPlaceId: "library", color: "黑色", tags: ["折叠伞", "自动开合"], description: "图书馆一楼阅览区的椅子旁捡到，伞套也在。", imageUrl: "/images/demo/found-umbrella.webp", hoursAgo: 17, matchedAfterHours: 2, secretHint: "红色五角星贴纸", privatePlace: "靠近西侧书架第3排", privateTime: "昨晚闭馆前约9点半" },
  { id: "lost-umbrella", type: "lost", title: "遗失黑色自动折叠伞", category: "生活用品", location: "图书馆", campusPlaceId: "library", color: "黑色", tags: ["折叠伞", "自动开合"], description: "昨天在一楼阅览区自习，离开时忘记拿伞。", hoursAgo: 21, matchedAfterHours: 6 },
  { id: "found-earbuds", type: "found", title: "白色无线蓝牙耳机", category: "电子数码", location: "食堂", campusPlaceId: "weizhuang-dining", color: "白色", tags: ["无线耳机", "充电盒"], description: "二号食堂靠窗桌上拾到一只耳机盒，盒里有耳机。", imageUrl: "/images/demo/found-earbuds.webp", hoursAgo: 8, matchedAfterHours: 1, secretHint: "充电盒底部有蓝色圆点", privatePlace: "二楼靠窗第三张餐桌", privateTime: "午饭高峰后1点左右" },
  { id: "lost-earbuds", type: "lost", title: "寻找白色蓝牙耳机", category: "电子数码", location: "食堂", campusPlaceId: "weizhuang-dining", color: "白色", tags: ["无线耳机", "充电盒"], description: "午饭后发现一起带出来的耳机和充电盒都不见了。", hoursAgo: 9, matchedAfterHours: 2 },
  { id: "found-card", type: "found", title: "深蓝色校园卡套", category: "证件卡包", location: "教学楼", campusPlaceId: "hongwen", color: "蓝色", tags: ["校园卡套", "挂绳"], description: "教学楼二楼走廊拾到，卡套带挂绳。", imageUrl: "/images/demo/found-card.webp", hoursAgo: 27, secretHint: "夹层里有猫咪贴纸", privatePlace: "204教室门口饮水机旁", privateTime: "上午第二节下课后" },
  { id: "lost-card", type: "lost", title: "遗失蓝色校园卡套", category: "证件卡包", location: "教学楼", campusPlaceId: "hongwen", color: "蓝色", tags: ["校园卡套", "挂绳"], description: "下课离开教室时漏拿卡套，可能落在二楼。", hoursAgo: 30 },
  { id: "found-bottle", type: "found", title: "绿色保温杯", category: "生活用品", location: "操场", campusPlaceId: "central-field", color: "绿色", tags: ["保温杯", "杯套"], description: "跑道入口附近的台阶上放着一个绿色杯子。", imageUrl: "/images/demo/found-bottle.webp", hoursAgo: 40, status: "resolved", matchedAfterHours: 5, secretHint: "杯套里面缝了白色小花", privatePlace: "主席台西侧看台台阶", privateTime: "傍晚体测结束后" },
  { id: "lost-bottle", type: "lost", title: "寻找绿色保温杯", category: "生活用品", location: "操场", campusPlaceId: "central-field", color: "绿色", tags: ["保温杯", "杯套"], description: "跑步前把水杯放在了入口台阶，已经取回。", hoursAgo: 41, status: "resolved", matchedAfterHours: 6 },
  { id: "found-notebook", type: "found", title: "紫色活页笔记本", category: "书籍文具", location: "图书馆", campusPlaceId: "library", color: "紫色", tags: ["笔记本", "活页"], description: "在三楼靠窗座位找到一本空白活页本。", imageUrl: "/images/demo/found-notebook.webp", hoursAgo: 14, secretHint: "封底内侧印着一只小鲸鱼", privatePlace: "三楼东区第6排插座旁", privateTime: "下午4点半自习换座时" },
  { id: "lost-notebook", type: "lost", title: "遗失紫色活页笔记本", category: "书籍文具", location: "图书馆", campusPlaceId: "library", color: "紫色", tags: ["笔记本", "活页"], description: "自习结束前把活页本留在三楼窗边。", hoursAgo: 20 },
  { id: "found-cap", type: "found", title: "米白色棒球帽", category: "衣物饰品", location: "操场", campusPlaceId: "central-field", color: "白色", tags: ["棒球帽", "遮阳"], description: "操场外看台发现一顶米白色帽子。", imageUrl: "/images/demo/found-cap.webp", hoursAgo: 11, secretHint: "帽檐内侧有黄色月亮刺绣", privatePlace: "篮球场南侧第三排长凳", privateTime: "傍晚打完球后6点左右" },
  { id: "lost-cap", type: "lost", title: "寻找米白色棒球帽", category: "衣物饰品", location: "操场", campusPlaceId: "central-field", color: "白色", tags: ["棒球帽", "遮阳"], description: "结束球类活动后找不到带来的帽子，可能遗漏在看台。", hoursAgo: 13 },
  { id: "found-keys", type: "found", title: "银色钥匙串", category: "其他", location: "宿舍区", campusPlaceId: "east-dorm-west", color: "银色", tags: ["钥匙", "挂件"], description: "宿舍区快递架附近捡到一串钥匙。", hoursAgo: 52, secretHint: "钥匙圈上挂着紫色小恐龙", privatePlace: "菜鸟驿站3号货架下方", privateTime: "中午取完快递12点半" },
  { id: "lost-keys", type: "lost", title: "遗失一串银色钥匙", category: "其他", location: "宿舍区", campusPlaceId: "east-dorm-west", color: "银色", tags: ["钥匙", "挂件"], description: "取快递回宿舍才发现钥匙串不见了。", hoursAgo: 53 },
  { id: "found-drive", type: "found", title: "黑色金属 U 盘", category: "电子数码", location: "教学楼", campusPlaceId: "engineering", color: "黑色", tags: ["U盘", "金属外壳"], description: "公共机房靠门一侧发现一个 U 盘，未查看文件。", hoursAgo: 106, status: "resolved", matchedAfterHours: 12, secretHint: "金属壳内侧有白色字母K", privatePlace: "302机房前排第2台主机旁", privateTime: "实验课下课前" },
  { id: "lost-scarf", type: "lost", title: "寻找灰色围巾", category: "衣物饰品", location: "宿舍区", campusPlaceId: "east-dorm-middle", color: "灰色", tags: ["围巾", "针织"], description: "从宿舍区外的长椅经过后发现围巾不见了。", hoursAgo: 32 },
  { id: "found-glasses", type: "found", title: "透明框眼镜", category: "衣物饰品", location: "其他", campusPlaceId: "service-center", color: "透明", tags: ["眼镜", "透明框"], description: "校园服务中心外的长椅上捡到一副眼镜。", hoursAgo: 6, secretHint: "左侧镜腿内侧有橙色横线", privatePlace: "服务台西侧宣传栏下长椅", privateTime: "上午10点办事大厅外" },
  { id: "lost-pencilcase", type: "lost", title: "寻找橙色笔袋", category: "书籍文具", location: "教学楼", campusPlaceId: "east-environment", color: "橙色", tags: ["笔袋", "拉链"], description: "在阶梯教室听讲结束后找不到橙色笔袋。", hoursAgo: 15 },
];

export function seedItems(now = Date.now()): StoredItem[] {
  const hour = 3_600_000;
  // Make the search example work even during the first hour after midnight.
  const shanghaiOffset = 8 * hour;
  const shanghaiMidnight = Math.floor((now + shanghaiOffset) / (24 * hour)) * 24 * hour - shanghaiOffset;
  return posts.map((post) => {
    const postedAt = now - post.hoursAgo * hour;
    const occurredAt = post.id.endsWith("-umbrella") ? shanghaiMidnight - 4 * hour : postedAt;
    const createdAt = new Date(Math.max(postedAt, occurredAt)).toISOString();
    return {
      item: {
        id: `demo-${post.id}`,
        type: post.type,
        title: post.title,
        category: post.category,
        location: post.location,
        campusPlaceId: post.campusPlaceId,
        color: post.color,
        tags: [...post.tags],
        description: post.description,
        imageUrl: post.imageUrl,
        status: post.status ?? "open",
        isDemo: true,
        canVerify: post.type === "found" && Boolean(post.secretHint && (post.privatePlace || post.privateTime)),
        occurredAt: new Date(occurredAt).toISOString(),
        createdAt,
        updatedAt: createdAt,
      },
      secretHint: post.secretHint,
      privatePlace: post.privatePlace,
      privateTime: post.privateTime,
      contactInfo: post.secretHint ? "微信 ptuxun_demo（演示专用）· 莆田学院校园服务中心" : undefined,
      firstMatchedAt: post.matchedAfterHours
        ? new Date(Math.min(now, Date.parse(createdAt) + post.matchedAfterHours * hour)).toISOString()
        : undefined,
    };
  });
}
