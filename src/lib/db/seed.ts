import type { CampusLocation, CampusPlaceId, ItemCategory, ItemStatus, PostType, StoredItem } from "@/types/api";
import type { BikeProfile, ParkingViolation, SharedBike } from "@/types/bike";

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
  minutesAgo: number;
  status?: ItemStatus;
  matchedAfterMinutes?: number;
  secretHint?: string;
  privatePlace?: string;
  privateTime?: string;
}

// Diverse, realistic campus vehicle posts with scattered timestamps (no mirrored pairs, sorted newest first).
const posts: SeedPost[] = [
  {
    id: "found-giant-white",
    type: "found",
    title: "白色捷安特山地车",
    category: "自行车",
    location: "食堂",
    campusPlaceId: "weizhuang-dining",
    color: "白色",
    tags: ["捷安特", "山地车", "U型锁", "后尾灯"],
    description: "中11楼食堂门口南侧停放区发现一辆白色捷安特山地车，已停放两天无人挪动，后轮上着黑色U型锁。",
    minutesAgo: 185,
    matchedAfterMinutes: 42,
    secretHint: "车架号后四位 7429；车座底部贴着荧光绿小贴纸",
    privatePlace: "食堂南侧自行车棚第二排靠东侧立柱旁",
    privateTime: "昨天午饭后约 13:15 巡查时发现",
  },
  {
    id: "lost-yadea-blue",
    type: "lost",
    title: "寻找浅蓝色雅迪电动车",
    category: "电动车",
    location: "图书馆",
    campusPlaceId: "library",
    color: "蓝色",
    tags: ["雅迪", "电动车", "黑色车篮", "手机支架"],
    description: "昨晚在李文正图书馆东侧停放区自习后下来发现车不在原位，车头装有黑色金属车篮和铝合金手机支架。",
    minutesAgo: 312,
    matchedAfterMinutes: 95,
  },
  {
    id: "found-merida-black",
    type: "found",
    title: "哑光黑美利达公路车",
    category: "自行车",
    location: "教学楼",
    campusPlaceId: "hongwen",
    color: "黑色",
    tags: ["美利达", "公路车", "密码锁", "白色水壶架"],
    description: "弘文楼楼下非机动车区长期停放的黑色弯把公路车，前叉右侧有轻微擦痕，带白色水壶架。",
    minutesAgo: 547,
    secretHint: "车架号后四位 3186；右把带末端塞子更换过红色金属堵头",
    privatePlace: "弘文楼西侧楼梯口下方栏杆处",
    privateTime: "前天下午第三节下课后 16:40",
  },
  {
    id: "lost-xiaomi-scooter",
    type: "lost",
    title: "报失深灰色小米电动滑板车",
    category: "滑板车",
    location: "教学楼",
    campusPlaceId: "engineering",
    color: "灰色",
    tags: ["小米", "电动滑板车", "折叠", "红色刹车线"],
    description: "在西1楼机电学院实验课后出来发现停在楼侧的深灰色小米滑板车不见了，刹车线为红色。",
    minutesAgo: 823,
  },
  {
    id: "found-aima-mint",
    type: "found",
    title: "薄荷绿爱玛电动自行车",
    category: "电动车",
    location: "宿舍区",
    campusPlaceId: "qinyuan-11",
    color: "绿色",
    tags: ["爱玛", "电动车", "复古圆灯", "米色座垫"],
    description: "沁园11号楼下停放棚角落停着一辆薄荷绿爱玛电动车，落灰明显，车头未拔雨衣罩。",
    minutesAgo: 1138,
    secretHint: "车架号后四位 9052；座桶内侧盖板贴有黄色保修二维码",
    privatePlace: "沁园11号楼东侧充电桩旁第三个车位",
    privateTime: "周三晚 21:05 宿管巡检登记",
  },
  {
    id: "lost-xds-silver",
    type: "lost",
    title: "寻找银灰色喜德盛山地车",
    category: "自行车",
    location: "食堂",
    campusPlaceId: "east-dining",
    color: "银色",
    tags: ["喜德盛", "山地车", "链条锁", "挡泥板"],
    description: "在东区食堂吃完晚饭后找不到停在门口的银灰色喜德盛山地车，后轮装有可拆卸黑色挡泥板。",
    minutesAgo: 1492,
  },
  {
    id: "found-ninebot-balance",
    type: "found",
    title: "白色九号电动平衡车",
    category: "平衡车",
    location: "操场",
    campusPlaceId: "central-field",
    color: "白色",
    tags: ["九号", "平衡车", "腿控杆"],
    description: "中区大操场西侧看台台阶下发现一台无人看管的白色九号平衡车，已暂存至校园服务中心。",
    minutesAgo: 1945,
    status: "resolved",
    matchedAfterMinutes: 140,
    secretHint: "机身底部序列号后四位 6614；右侧轮毂内侧有黑色防撞条",
    privatePlace: "操场西侧器材室门口长椅下",
    privateTime: "三天前傍晚 18:20",
  },
  {
    id: "found-decathlon-red",
    type: "found",
    title: "酒红色迪卡侬折叠自行车",
    category: "自行车",
    location: "宿舍区",
    campusPlaceId: "linlu-8",
    color: "红色",
    tags: ["迪卡侬", "折叠车", "后货架", "链条锁"],
    description: "林庐8号楼前停车区长期停放一辆酒红色折叠车，带黑色后货架和棕色皮质车座。",
    minutesAgo: 2380,
    secretHint: "车架号后四位 4820；折叠立管内侧有白色漆笔标记",
    privatePlace: "林庐8号楼北侧车棚最西端",
    privateTime: "周二上午 10:12",
  },
  {
    id: "lost-niu-black",
    type: "lost",
    title: "报失黑色小牛电动车",
    category: "电动车",
    location: "操场",
    campusPlaceId: "east-gym",
    color: "黑色",
    tags: ["小牛", "电动车", "碟刹锁", "环形日行灯"],
    description: "在紫霄体育馆打完球出来发现停在东侧停放区的黑色小牛电动车不见了，车把左侧挂着灰色头盔扣。",
    minutesAgo: 2894,
    status: "resolved",
    matchedAfterMinutes: 215,
  },
  {
    id: "found-tailg-yellow",
    type: "found",
    title: "奶黄色台铃电动车",
    category: "电动车",
    location: "食堂",
    campusPlaceId: "linlu-dining",
    color: "黄色",
    tags: ["台铃", "电动车", "白色车筐", "后靠背"],
    description: "西区食堂北侧停车线内发现一辆奶黄色台铃电动车，停放多日且后轮胎略亏气。",
    minutesAgo: 3417,
    secretHint: "车架号后四位 1973；脚踏板下方电池仓盖有浅蓝贴纸",
    privatePlace: "西区食堂北门右侧第三排",
    privateTime: "周一中午 12:38",
  },
  {
    id: "lost-forever-green",
    type: "lost",
    title: "寻找墨绿色永久通勤自行车",
    category: "自行车",
    location: "宿舍区",
    campusPlaceId: "weizhuang-10",
    color: "绿色",
    tags: ["永久", "通勤车", "藤编车篮", "复古铃铛"],
    description: "停在渭庄10号楼南排棚区的墨绿色复古通勤车不见了，车头配有浅棕色藤编车篮和铜色铃铛。",
    minutesAgo: 4125,
  },
  {
    id: "found-ninebot-scooter",
    type: "found",
    title: "黑色九号电动滑板车",
    category: "滑板车",
    location: "教学楼",
    campusPlaceId: "east-medicine",
    color: "黑色",
    tags: ["九号", "电动滑板车", "橙色轮圈", "密码锁"],
    description: "基础医学院教学楼南侧停放区发现一辆带橙色轮圈装饰的黑色九号滑板车，已连续三天未移动。",
    minutesAgo: 4760,
    secretHint: "机身编号后四位 5508；折叠扣内侧贴有一条反光贴",
    privatePlace: "基础医学院一楼大厅东侧柱子旁",
    privateTime: "上周日下午 15:22",
  },
  {
    id: "lost-phoenix-white",
    type: "lost",
    title: "寻找米白色凤凰折叠单车",
    category: "自行车",
    location: "图书馆",
    campusPlaceId: "library",
    color: "白色",
    tags: ["凤凰", "折叠车", "粉色锁", "后座垫"],
    description: "在图书馆北侧停放区丢了一辆米白色凤凰折叠自行车，锁具是粉色钢缆密码锁，已顺利找回。",
    minutesAgo: 5610,
    status: "resolved",
    matchedAfterMinutes: 185,
  },
  {
    id: "found-luyuan-grey",
    type: "found",
    title: "水泥灰绿源电动自行车",
    category: "电动车",
    location: "教学楼",
    campusPlaceId: "central-5",
    color: "灰色",
    tags: ["绿源", "电动车", "风挡", "尾箱"],
    description: "中5楼（郑樵楼）北侧非机动车位发现一辆水泥灰绿源电动车，带透明小风挡和黑色尾箱，长期未挪动。",
    minutesAgo: 6284,
    secretHint: "车架号后四位 8241；尾箱内衬左侧粘有白色编号标签",
    privatePlace: "中5楼北侧配电箱旁停车位",
    privateTime: "上周六上午 09:47",
  },
];

export function seedItems(now = Date.now()): StoredItem[] {
  const minute = 60_000;
  return posts.map((post) => {
    const occurredAt = new Date(now - post.minutesAgo * minute).toISOString();
    const createdAt = occurredAt;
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
        occurredAt,
        createdAt,
        updatedAt: createdAt,
      },
      secretHint: post.secretHint,
      privatePlace: post.privatePlace,
      privateTime: post.privateTime,
      contactInfo: post.secretHint ? "wx_qiji_keeper01" : undefined,
      firstMatchedAt: post.matchedAfterMinutes
        ? new Date(Math.min(now, Date.parse(createdAt) + post.matchedAfterMinutes * minute)).toISOString()
        : undefined,
    };
  });
}

export function seedBikes(now = Date.now()): BikeProfile[] {
  const hour = 3_600_000;
  return [
    {
      id: "demo-bike-giant-01",
      ownerId: "demo:loser",
      brand: "捷安特 ATX 720",
      vehicleType: "自行车",
      color: "白色",
      frameNumber: "GA720PTU20267429",
      parkingZoneId: "weizhuang-dining",
      parkingZoneLabel: "中11楼（中区食堂/紫霄餐厅）",
      messages: [
        {
          id: "demo-bike-msg-01",
          content: "同学你好，你的后尾灯忘关了，帮你按掉了～",
          createdAt: new Date(now - 5 * hour - 17 * 60_000).toISOString(),
        },
      ],
      createdAt: new Date(now - 72 * hour - 11 * 60_000).toISOString(),
    },
    {
      id: "demo-bike-yadea-02",
      ownerId: "demo:owner-2",
      brand: "雅迪 DE2",
      vehicleType: "电动车",
      color: "浅蓝色",
      frameNumber: "YD2025PTU88412",
      parkingZoneId: "library",
      parkingZoneLabel: "中1楼（李文正图书馆）",
      messages: [],
      createdAt: new Date(now - 96 * hour - 34 * 60_000).toISOString(),
    },
    {
      id: "demo-bike-xds-03",
      ownerId: "demo:owner-3",
      brand: "喜德盛 英雄380",
      vehicleType: "自行车",
      color: "银灰色",
      frameNumber: "XDS380PTU44109",
      parkingZoneId: "east-dining",
      parkingZoneLabel: "东区食堂",
      messages: [],
      createdAt: new Date(now - 120 * hour - 22 * 60_000).toISOString(),
    },
  ];
}

export function seedViolations(now = Date.now()): ParkingViolation[] {
  const minute = 60_000;
  return [
    {
      id: "demo-violation-01",
      reporterId: "demo:finder",
      campusPlaceId: "weizhuang-dining",
      locationLabel: "中11楼（中区食堂/紫霄餐厅）南门通道口",
      violationType: "堵通道",
      description: "两辆未入线电动车横停在食堂南侧出入口斜坡，影响高峰期通行。",
      status: "pending",
      createdAt: new Date(now - 94 * minute).toISOString(),
    },
    {
      id: "demo-violation-02",
      reporterId: "demo:finder",
      campusPlaceId: "hongwen",
      locationLabel: "中6楼（弘文楼）西侧消防栓旁",
      violationType: "占消防位",
      description: "一辆黑色山地车锁在消防通道黄线区域内。",
      status: "pending",
      createdAt: new Date(now - 418 * minute).toISOString(),
    },
    {
      id: "demo-violation-03",
      reporterId: "demo:finder",
      campusPlaceId: "linlu-8",
      locationLabel: "林庐8号楼北侧车棚角落",
      violationType: "长期占位",
      description: "生锈无主自行车长期占用前排充电位，已移至暂存区。",
      status: "resolved",
      createdAt: new Date(now - 2630 * minute).toISOString(),
      resolvedAt: new Date(now - 1810 * minute).toISOString(),
    },
  ];
}

export function seedSharedBikes(): SharedBike[] {
  return [
    { id: "sb-ptu-01", code: "PTU-001", label: "校内通勤单车 #01", vehicleType: "自行车", color: "晴空蓝", parkingZoneId: "weizhuang-dining", parkingZoneLabel: "中11楼（中区食堂/紫霄餐厅）", status: "available" },
    { id: "sb-ptu-02", code: "PTU-002", label: "校内通勤单车 #02", vehicleType: "自行车", color: "晴空蓝", parkingZoneId: "weizhuang-dining", parkingZoneLabel: "中11楼（中区食堂/紫霄餐厅）", status: "available" },
    { id: "sb-ptu-03", code: "PTU-003", label: "校内轻便电单车 #03", vehicleType: "电动车", color: "深海蓝", parkingZoneId: "library", parkingZoneLabel: "中1楼（李文正图书馆）", status: "available" },
    { id: "sb-ptu-04", code: "PTU-004", label: "校内通勤单车 #04", vehicleType: "自行车", color: "晴空蓝", parkingZoneId: "library", parkingZoneLabel: "中1楼（李文正图书馆）", status: "available" },
    { id: "sb-ptu-05", code: "PTU-005", label: "校内通勤单车 #05", vehicleType: "自行车", color: "银灰色", parkingZoneId: "hongwen", parkingZoneLabel: "中6楼（弘文楼）", status: "available" },
    { id: "sb-ptu-06", code: "PTU-006", label: "校内轻便电单车 #06", vehicleType: "电动车", color: "深海蓝", parkingZoneId: "hongwen", parkingZoneLabel: "中6楼（弘文楼）", status: "available" },
    { id: "sb-ptu-07", code: "PTU-007", label: "校内通勤单车 #07", vehicleType: "自行车", color: "晴空蓝", parkingZoneId: "linlu-8", parkingZoneLabel: "林庐8号楼", status: "available" },
    { id: "sb-ptu-08", code: "PTU-008", label: "校内通勤单车 #08", vehicleType: "自行车", color: "银灰色", parkingZoneId: "service-center", parkingZoneLabel: "校园服务中心", status: "available" },
    { id: "sb-ptu-09", code: "PTU-009", label: "校内轻便电单车 #09", vehicleType: "电动车", color: "深海蓝", parkingZoneId: "east-dining", parkingZoneLabel: "东区食堂", status: "available" },
    { id: "sb-ptu-10", code: "PTU-010", label: "校内通勤单车 #10", vehicleType: "自行车", color: "晴空蓝", parkingZoneId: "linlu-dining", parkingZoneLabel: "林庐餐厅（西区食堂）", status: "maintenance" },
  ];
}
