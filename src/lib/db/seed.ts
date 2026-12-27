import type { CampusLocation, CampusPlaceId, ItemCategory, ItemStatus, PostType, StoredItem } from "@/types/api";
import type { BikeProfile, ParkingViolation, SharedBike, ZombieBike } from "@/types/bike";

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

// 历史命名：posts / seedItems() 实际为当前车辆与寻车示例数据，/api/items 与评估脚本仍依赖，勿按旧项目代码删除。
// Bicycles only (PTU campus restricts e-bikes). Varied brands, colors, zones and timestamps.
const posts: SeedPost[] = [
  {
    id: "found-giant-white",
    type: "found",
    title: "白色捷安特山地车",
    category: "山地车",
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
    id: "lost-trek-blue",
    type: "lost",
    title: "寻找浅蓝色崔克公路车",
    category: "公路车",
    location: "图书馆",
    campusPlaceId: "library",
    color: "蓝色",
    tags: ["崔克", "公路车", "水壶架", "密码锁"],
    description: "昨晚在李文正图书馆东侧停放区自习后下来发现车不在原位，弯把黑色把带，装有金属水壶架。",
    minutesAgo: 312,
    matchedAfterMinutes: 95,
  },
  {
    id: "found-merida-black",
    type: "found",
    title: "哑光黑美利达公路车",
    category: "公路车",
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
    id: "lost-decathlon-grey",
    type: "lost",
    title: "报失深灰色迪卡侬通勤车",
    category: "通勤车",
    location: "教学楼",
    campusPlaceId: "engineering",
    color: "灰色",
    tags: ["迪卡侬", "通勤车", "前车筐", "挡泥板"],
    description: "在西1楼机电学院实验课后出来发现停在楼侧的深灰色通勤自行车不见了，前轮配黑色网篮。",
    minutesAgo: 823,
  },
  {
    id: "found-meituan-yellow-01",
    type: "found",
    title: "黄色美团共享单车（未落锁）",
    category: "共享单车",
    location: "宿舍区",
    campusPlaceId: "qinyuan-11",
    color: "黄色",
    tags: ["美团", "共享单车", "黄色", "未归位"],
    description: "沁园11号楼下草坪旁停放一辆黄色共享单车，偏离规范停车线，已移至车棚边。",
    minutesAgo: 1138,
    secretHint: "车筐右侧有校园公益贴纸痕迹；车座高度调在偏低档位",
    privatePlace: "沁园11号楼东侧车棚最外排",
    privateTime: "周三晚 21:05 宿管巡检登记",
  },
  {
    id: "lost-xds-silver",
    type: "lost",
    title: "寻找银灰色喜德盛山地车",
    category: "山地车",
    location: "食堂",
    campusPlaceId: "east-dining",
    color: "银色",
    tags: ["喜德盛", "山地车", "链条锁", "挡泥板"],
    description: "在东区食堂吃完晚饭后找不到停在门口的银灰色喜德盛山地车，后轮装有可拆卸黑色挡泥板。",
    minutesAgo: 1492,
  },
  {
    id: "found-giant-white-02",
    type: "found",
    title: "白色捷安特弯把公路车",
    category: "公路车",
    location: "操场",
    campusPlaceId: "central-field",
    color: "白色",
    tags: ["捷安特", "公路车", "白色把带"],
    description: "中区大操场西侧看台台阶下发现一辆长期无人认领的白色公路车，已暂存至校园服务中心。",
    minutesAgo: 1945,
    status: "resolved",
    matchedAfterMinutes: 140,
    secretHint: "车架号后四位 6614；下管贴有一枚小型蓝色反光条",
    privatePlace: "操场西侧器材室门口栏杆处",
    privateTime: "三天前傍晚 18:20",
  },
  {
    id: "found-decathlon-red",
    type: "found",
    title: "酒红色迪卡侬折叠自行车",
    category: "通勤车",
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
    id: "lost-merida-black-02",
    type: "lost",
    title: "报失黑色美利达挑战者山地车",
    category: "山地车",
    location: "操场",
    campusPlaceId: "east-gym",
    color: "黑色",
    tags: ["美利达", "山地车", "碟刹", "前叉黑"],
    description: "在紫霄体育馆打完球出来发现停在东侧停放区的黑色山地车不见了，已顺利找回。",
    minutesAgo: 2894,
    status: "resolved",
    matchedAfterMinutes: 215,
  },
  {
    id: "found-meituan-yellow-02",
    type: "found",
    title: "黄色共享单车（车座损坏）",
    category: "共享单车",
    location: "食堂",
    campusPlaceId: "linlu-dining",
    color: "黄色",
    tags: ["共享单车", "黄色", "待报修"],
    description: "西区食堂北侧停车线内发现一辆黄色共享单车，后轮胎明显亏气且车座松动，建议报修。",
    minutesAgo: 3417,
    secretHint: "车篮底部卡着一张空白便签纸",
    privatePlace: "西区食堂北门右侧第三排",
    privateTime: "周一中午 12:38",
  },
  {
    id: "lost-forever-green",
    type: "lost",
    title: "寻找墨绿色永久通勤自行车",
    category: "通勤车",
    location: "宿舍区",
    campusPlaceId: "weizhuang-10",
    color: "绿色",
    tags: ["永久", "通勤车", "藤编车篮", "复古铃铛"],
    description: "停在渭庄10号楼南排棚区的墨绿色复古通勤车不见了，车头配有浅棕色藤编车篮和铜色铃铛。",
    minutesAgo: 4125,
  },
  {
    id: "found-xds-black",
    type: "found",
    title: "黑色喜德盛黑客380山地车",
    category: "山地车",
    location: "教学楼",
    campusPlaceId: "east-medicine",
    color: "黑色",
    tags: ["喜德盛", "山地车", "橙色贴花", "密码锁"],
    description: "基础医学院教学楼南侧停放区发现一辆带橙色贴花的黑色山地车，已连续三天未移动。",
    minutesAgo: 4760,
    secretHint: "车架号后四位 5508；立管内侧贴有一条反光贴",
    privatePlace: "基础医学院一楼大厅东侧柱子旁",
    privateTime: "上周日下午 15:22",
  },
  {
    id: "lost-phoenix-white",
    type: "lost",
    title: "寻找米白色凤凰折叠单车",
    category: "通勤车",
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
    id: "found-giant-grey",
    type: "found",
    title: "水泥灰捷安特城市通勤车",
    category: "通勤车",
    location: "教学楼",
    campusPlaceId: "central-5",
    color: "灰色",
    tags: ["捷安特", "通勤车", "黑色尾架", "车铃"],
    description: "中5楼（郑樵楼）北侧非机动车位发现一辆水泥灰通勤自行车，带黑色后货架，长期未挪动。",
    minutesAgo: 6284,
    secretHint: "车架号后四位 8241；后货架底部贴有白色编号标签",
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
      vehicleType: "山地车",
      color: "白色",
      frameNumber: "GA720PTU20267429",
      parkingZoneId: "weizhuang-dining",
      parkingZoneLabel: "中11楼（中区食堂/紫霄餐厅）",
      messages: [
        {
          id: "demo-bike-msg-move-01",
          kind: "move_request",
          status: "pending",
          violationId: "demo-violation-01",
          content: "停在中11楼食堂南门斜坡边，请尽快挪入停车线内。",
          createdAt: new Date(now - 38 * 60_000).toISOString(),
        },
        {
          id: "demo-bike-msg-01",
          kind: "reminder",
          status: "handled",
          content: "同学你好，你的后尾灯忘关了，帮你按掉了～",
          createdAt: new Date(now - 5 * hour - 17 * 60_000).toISOString(),
          handledAt: new Date(now - 4 * hour).toISOString(),
        },
      ],
      createdAt: new Date(now - 72 * hour - 11 * 60_000).toISOString(),
    },
    {
      id: "demo-bike-trek-02",
      ownerId: "demo:owner-2",
      brand: "崔克 Domane AL2",
      vehicleType: "公路车",
      color: "浅蓝色",
      frameNumber: "TK2025PTU88412",
      parkingZoneId: "library",
      parkingZoneLabel: "中1楼（李文正图书馆）",
      messages: [],
      createdAt: new Date(now - 96 * hour - 34 * 60_000).toISOString(),
    },
    {
      id: "demo-bike-xds-03",
      ownerId: "demo:owner-3",
      brand: "喜德盛 英雄380",
      vehicleType: "山地车",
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
      reporterId: "demo:loser",
      campusPlaceId: "weizhuang-dining",
      locationLabel: "中11楼（中区食堂/紫霄餐厅）南门斜坡",
      violationType: "堵通道",
      description: "两辆自行车横停在食堂南侧出入口斜坡，影响饭点通行。",
      status: "notified",
      linkedBikeId: "demo-bike-giant-01",
      notifiedAt: new Date(now - 38 * minute).toISOString(),
      createdAt: new Date(now - 94 * minute).toISOString(),
    },
    {
      id: "demo-violation-02",
      reporterId: "demo:finder",
      campusPlaceId: "hongwen",
      locationLabel: "中6楼（弘文楼）西侧消防栓旁",
      violationType: "占消防位",
      description: "一辆黑色山地车锁在消防通道黄线区域内，未见登记二维码。",
      status: "pending",
      createdAt: new Date(now - 418 * minute).toISOString(),
    },
    {
      id: "demo-violation-03",
      reporterId: "demo:finder",
      campusPlaceId: "library",
      locationLabel: "中1楼（李文正图书馆）东侧台阶边",
      violationType: "未入线",
      description: "三辆单车超出白色停车框占用人行道。",
      status: "pending",
      createdAt: new Date(now - 690 * minute).toISOString(),
    },
    {
      id: "demo-violation-04",
      reporterId: "demo:finder",
      campusPlaceId: "linlu-8",
      locationLabel: "林庐8号楼北侧车棚角落",
      violationType: "长期占位",
      description: "生锈无主自行车长期占用前排停车位，已转入僵尸车清理。",
      status: "resolved",
      resolutionNote: "已移交暂存区并列入僵尸车公示",
      createdAt: new Date(now - 2630 * minute).toISOString(),
      resolvedAt: new Date(now - 1810 * minute).toISOString(),
    },
  ];
}

export function seedZombies(now = Date.now()): ZombieBike[] {
  const day = 86_400_000;
  return [
    {
      id: "demo-zombie-01",
      title: "银灰色无主山地车（前后轮干瘪生锈）",
      campusPlaceId: "linlu-8",
      locationLabel: "林庐8号楼北侧车棚最西端",
      description: "车链条严重锈蚀、积灰厚重，宿管反馈超过两学期未移动。",
      stage: "public_notice",
      noticeUntil: new Date(now + 5 * day).toISOString(),
      reporterId: "demo:finder",
      createdAt: new Date(now - 2 * day).toISOString(),
      updatedAt: new Date(now - 1 * day).toISOString(),
    },
    {
      id: "demo-zombie-02",
      title: "深蓝色老旧通勤车（车座破损）",
      campusPlaceId: "weizhuang-10",
      locationLabel: "渭庄10号楼南排棚区角落",
      description: "后轮钢圈变形，无二维码档案，连续 30 天未挪动。",
      stage: "reported",
      reporterId: "demo:loser",
      createdAt: new Date(now - 6 * 3_600_000).toISOString(),
      updatedAt: new Date(now - 6 * 3_600_000).toISOString(),
    },
    {
      id: "demo-zombie-03",
      title: "酒红色折叠单车（已移至校园暂存区）",
      campusPlaceId: "service-center",
      locationLabel: "西区校园服务中心北侧暂存点",
      description: "公示期满无人认领，保卫处已统一编号暂存待领。",
      stage: "impounded",
      reporterId: "demo:finder",
      createdAt: new Date(now - 12 * day).toISOString(),
      updatedAt: new Date(now - 3 * day).toISOString(),
    },
  ];
}

// PTU campus only permits bicycles; shared bikes are yellow (demo records for borrow/return workflow).
export function seedSharedBikes(): SharedBike[] {
  return [
    { id: "sb-ptu-01", code: "MT-001", label: "校内黄色共享单车 #01", vehicleType: "自行车", color: "美团黄", parkingZoneId: "weizhuang-dining", parkingZoneLabel: "中11楼（中区食堂/紫霄餐厅）", status: "available" },
    { id: "sb-ptu-02", code: "MT-002", label: "校内黄色共享单车 #02", vehicleType: "自行车", color: "美团黄", parkingZoneId: "weizhuang-dining", parkingZoneLabel: "中11楼（中区食堂/紫霄餐厅）", status: "available" },
    { id: "sb-ptu-03", code: "MT-003", label: "校内黄色共享单车 #03", vehicleType: "自行车", color: "美团黄", parkingZoneId: "library", parkingZoneLabel: "中1楼（李文正图书馆）", status: "available" },
    { id: "sb-ptu-04", code: "MT-004", label: "校内黄色共享单车 #04", vehicleType: "自行车", color: "美团黄", parkingZoneId: "library", parkingZoneLabel: "中1楼（李文正图书馆）", status: "available" },
    { id: "sb-ptu-05", code: "MT-005", label: "校内黄色共享单车 #05", vehicleType: "自行车", color: "美团黄", parkingZoneId: "hongwen", parkingZoneLabel: "中6楼（弘文楼）", status: "available" },
    { id: "sb-ptu-06", code: "MT-006", label: "校内黄色共享单车 #06", vehicleType: "自行车", color: "美团黄", parkingZoneId: "hongwen", parkingZoneLabel: "中6楼（弘文楼）", status: "available" },
    { id: "sb-ptu-07", code: "MT-007", label: "校内黄色共享单车 #07", vehicleType: "自行车", color: "美团黄", parkingZoneId: "linlu-8", parkingZoneLabel: "林庐8号楼", status: "available" },
    { id: "sb-ptu-08", code: "MT-008", label: "校内黄色共享单车 #08", vehicleType: "自行车", color: "美团黄", parkingZoneId: "central-field", parkingZoneLabel: "中区大操场", status: "available" },
    { id: "sb-ptu-09", code: "MT-009", label: "校内黄色共享单车 #09", vehicleType: "自行车", color: "美团黄", parkingZoneId: "east-dining", parkingZoneLabel: "东区食堂", status: "available" },
    { id: "sb-ptu-10", code: "MT-010", label: "校内黄色共享单车 #10", vehicleType: "自行车", color: "美团黄", parkingZoneId: "linlu-dining", parkingZoneLabel: "西区食堂", status: "maintenance" },
  ];
}
