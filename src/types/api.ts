export const POST_TYPES = ["lost", "found"] as const;
export const ITEM_STATUSES = ["open", "verifying", "claimed", "resolved"] as const;
export const ITEM_CATEGORIES = ["电子数码", "证件卡包", "生活用品", "书籍文具", "衣物饰品", "其他"] as const;
export const CAMPUS_LOCATIONS = ["图书馆", "教学楼", "食堂", "操场", "宿舍区", "其他"] as const;

export type PostType = (typeof POST_TYPES)[number];
export type ItemStatus = (typeof ITEM_STATUSES)[number];
export type DemoRole = "loser" | "finder" | "admin";
export type ItemCategory = (typeof ITEM_CATEGORIES)[number];
export type CampusLocation = (typeof CAMPUS_LOCATIONS)[number];

export const CAMPUS_ZONES = ["西区", "中区", "东区"] as const;
export type CampusZone = (typeof CAMPUS_ZONES)[number];

// Keep existing identifiers and broad location categories for API and matching compatibility.
const campusPlaceData = [
  { id: "west-gate", zone: "西区", name: "西区大门", aliases: ["西门"], location: "其他" },
  { id: "engineering", zone: "西区", name: "西1楼（机电与信息工程学院）", aliases: ["西1楼","西一楼","机电楼","机电与信息工程学院"], location: "教学楼" },
  { id: "west-2", zone: "西区", name: "西2楼（机电与信息工程学院）", aliases: ["西2楼","西二楼"], location: "教学楼" },
  { id: "west-3", zone: "西区", name: "西3楼（土木工程学院）", aliases: ["西3楼","西三楼","土木工程学院"], location: "教学楼" },
  { id: "west-4", zone: "西区", name: "西4楼（工程实训中心）", aliases: ["西4楼","西四楼","工程实训中心"], location: "教学楼" },
  { id: "west-5", zone: "西区", name: "西5楼（结构实验室）", aliases: ["西5楼","西五楼","结构实验室"], location: "教学楼" },
  { id: "linlu-dining", zone: "西区", name: "西区食堂", aliases: ["林庐食堂","西区的食堂"], location: "食堂" },
  { id: "service-center", zone: "西区", name: "莆阳学府校园服务中心", aliases: ["莆田学院校园服务中心","校园服务中心","服务中心"], location: "其他" },
  { id: "west-express", zone: "西区", name: "西区菜鸟驿站", aliases: [], location: "其他" },
  { id: "west-lake", zone: "西区", name: "澄湖", aliases: [], location: "其他" },
  { id: "linlu-1", zone: "西区", name: "林庐1", aliases: ["林庐1号楼","林庐1栋","林庐1号"], location: "宿舍区" },
  { id: "linlu-2", zone: "西区", name: "林庐2", aliases: ["林庐2号楼","林庐2栋","林庐2号"], location: "宿舍区" },
  { id: "linlu-3", zone: "西区", name: "林庐3", aliases: ["林庐3号楼","林庐3栋","林庐3号"], location: "宿舍区" },
  { id: "linlu-4", zone: "西区", name: "林庐4", aliases: ["林庐4号楼","林庐4栋","林庐4号"], location: "宿舍区" },
  { id: "linlu-5", zone: "西区", name: "林庐5", aliases: ["林庐5号楼","林庐5栋","林庐5号"], location: "宿舍区" },
  { id: "linlu-6", zone: "西区", name: "林庐6", aliases: ["林庐6号楼","林庐6栋","林庐6号"], location: "宿舍区" },
  { id: "linlu-7", zone: "西区", name: "林庐7", aliases: ["林庐7号楼","林庐7栋","林庐7号"], location: "宿舍区" },
  { id: "linlu-8", zone: "西区", name: "林庐8", aliases: ["林庐8号楼","林庐8栋","林庐8号"], location: "宿舍区" },
  { id: "linlu-9", zone: "西区", name: "林庐9", aliases: ["林庐9号楼","林庐9栋","林庐9号"], location: "宿舍区" },
  { id: "linlu-10", zone: "西区", name: "林庐10", aliases: ["林庐10号楼","林庐10栋","林庐10号"], location: "宿舍区" },
  { id: "linlu-11", zone: "西区", name: "林庐11", aliases: ["林庐11号楼","林庐11栋","林庐11号"], location: "宿舍区" },
  { id: "linlu-12", zone: "西区", name: "林庐12", aliases: ["林庐12号楼","林庐12栋","林庐12号"], location: "宿舍区" },
  { id: "linlu-13", zone: "西区", name: "林庐13", aliases: ["林庐13号楼","林庐13栋","林庐13号"], location: "宿舍区" },
  { id: "linlu-14", zone: "西区", name: "林庐14", aliases: ["林庐14号楼","林庐14栋","林庐14号"], location: "宿舍区" },
  { id: "linlu-15", zone: "西区", name: "林庐15", aliases: ["林庐15号楼","林庐15栋","林庐15号"], location: "宿舍区" },
  { id: "linlu-16", zone: "西区", name: "林庐16", aliases: ["林庐16号楼","林庐16栋","林庐16号"], location: "宿舍区" },
  { id: "linlu-17", zone: "西区", name: "林庐17", aliases: ["林庐17号楼","林庐17栋","林庐17号"], location: "宿舍区" },
  { id: "linlu-18", zone: "西区", name: "林庐18", aliases: ["林庐18号楼","林庐18栋","林庐18号"], location: "宿舍区" },
  { id: "linlu-19", zone: "西区", name: "林庐19", aliases: ["林庐19号楼","林庐19栋","林庐19号"], location: "宿舍区" },
  { id: "linlu-20", zone: "西区", name: "林庐20", aliases: ["林庐20号楼","林庐20栋","林庐20号"], location: "宿舍区" },
  { id: "linlu-21", zone: "西区", name: "林庐21", aliases: ["林庐21号楼","林庐21栋","林庐21号"], location: "宿舍区" },
  { id: "linlu-22", zone: "西区", name: "林庐22", aliases: ["林庐22号楼","林庐22栋","林庐22号"], location: "宿舍区" },
  { id: "linlu-23", zone: "西区", name: "林庐23", aliases: ["林庐23号楼","林庐23栋","林庐23号"], location: "宿舍区" },
  { id: "linlu-24", zone: "西区", name: "林庐24", aliases: ["林庐24号楼","林庐24栋","林庐24号"], location: "宿舍区" },
  { id: "linlu-25", zone: "西区", name: "林庐25", aliases: ["林庐25号楼","林庐25栋","林庐25号"], location: "宿舍区" },
  { id: "library", zone: "中区", name: "中1楼（李文正图书馆）", aliases: ["中1楼","中一楼","李文正图书馆","李文正","图书馆"], location: "图书馆" },
  { id: "central-2", zone: "中区", name: "中2楼（蔡襄楼，管理学院/马克思主义学院）", aliases: ["中2楼","中二楼","蔡襄楼","管理学院","马克思主义学院"], location: "教学楼" },
  { id: "central-3", zone: "中区", name: "中3楼（商学院）", aliases: ["中3楼","中三楼","商学院"], location: "教学楼" },
  { id: "central-4", zone: "中区", name: "中4楼（文龙楼，外国语学院）", aliases: ["中4楼","中四楼","文龙楼","外国语学院"], location: "教学楼" },
  { id: "central-5", zone: "中区", name: "中5楼（郑樵楼，数学与金融学院）", aliases: ["中5楼","中五楼","中五","郑樵楼","数学与金融学院"], location: "教学楼" },
  { id: "hongwen", zone: "中区", name: "中6楼（弘文楼，文化与传播学院）", aliases: ["中6楼","中六楼","中六","弘文楼","文化与传播学院"], location: "教学楼" },
  { id: "central-7", zone: "中区", name: "中7楼（明道楼，基础教育学院）", aliases: ["中7楼","中七楼","明道楼","基础教育学院"], location: "教学楼" },
  { id: "central-8", zone: "中区", name: "中8楼（尚雅楼，音乐学院）", aliases: ["中8楼","中八楼","尚雅楼","音乐学院"], location: "教学楼" },
  { id: "central-9", zone: "中区", name: "中9楼（琴房楼）", aliases: ["中9楼","中九楼","琴房楼"], location: "教学楼" },
  { id: "central-10", zone: "中区", name: "中10楼（音乐厅）", aliases: ["中10楼","中十楼","音乐厅"], location: "教学楼" },
  { id: "weizhuang-dining", zone: "中区", name: "中11楼（中区食堂/紫霄餐厅）", aliases: ["中11楼","中十一楼","中区食堂","紫霄餐厅","中区的食堂","渭庄食堂","二号食堂"], location: "食堂" },
  { id: "central-12", zone: "中区", name: "中12楼", aliases: ["中十二楼"], location: "教学楼" },
  { id: "mazu", zone: "中区", name: "妈祖文化研究院", aliases: [], location: "教学楼" },
  { id: "incense", zone: "中区", name: "香文化产业研究院", aliases: [], location: "教学楼" },
  { id: "central-plaza", zone: "中区", name: "大爱广场", aliases: [], location: "其他" },
  { id: "name-stone", zone: "中区", name: "校名石", aliases: [], location: "其他" },
  { id: "lide", zone: "中区", name: "立德大道", aliases: [], location: "其他" },
  { id: "qipan", zone: "中区", name: "旗盘大道", aliases: [], location: "其他" },
  { id: "central-express", zone: "中区", name: "中区菜鸟驿站（渭庄17左侧）", aliases: ["中区菜鸟驿站","渭庄17左侧菜鸟驿站"], location: "其他" },
  { id: "central-lake", zone: "中区", name: "渭湖", aliases: [], location: "其他" },
  { id: "central-field", zone: "中区", name: "中区大操场", aliases: ["渭庄大操场","渭庄操场","中区操场","大操场"], location: "操场" },
  { id: "weizhuang-1", zone: "中区", name: "渭庄1", aliases: ["渭庄1号楼","渭庄1栋","渭庄1号"], location: "宿舍区" },
  { id: "weizhuang-2", zone: "中区", name: "渭庄2", aliases: ["渭庄2号楼","渭庄2栋","渭庄2号"], location: "宿舍区" },
  { id: "weizhuang-3", zone: "中区", name: "渭庄3", aliases: ["渭庄3号楼","渭庄3栋","渭庄3号"], location: "宿舍区" },
  { id: "weizhuang-4", zone: "中区", name: "渭庄4", aliases: ["渭庄4号楼","渭庄4栋","渭庄4号"], location: "宿舍区" },
  { id: "weizhuang-5", zone: "中区", name: "渭庄5", aliases: ["渭庄5号楼","渭庄5栋","渭庄5号"], location: "宿舍区" },
  { id: "weizhuang-6", zone: "中区", name: "渭庄6", aliases: ["渭庄6号楼","渭庄6栋","渭庄6号"], location: "宿舍区" },
  { id: "weizhuang-7", zone: "中区", name: "渭庄7", aliases: ["渭庄7号楼","渭庄7栋","渭庄7号"], location: "宿舍区" },
  { id: "weizhuang-8", zone: "中区", name: "渭庄8", aliases: ["渭庄8号楼","渭庄8栋","渭庄8号"], location: "宿舍区" },
  { id: "weizhuang-9", zone: "中区", name: "渭庄9", aliases: ["渭庄9号楼","渭庄9栋","渭庄9号"], location: "宿舍区" },
  { id: "weizhuang-10", zone: "中区", name: "渭庄10", aliases: ["渭庄10号楼","渭庄10栋","渭庄10号"], location: "宿舍区" },
  { id: "weizhuang-11", zone: "中区", name: "渭庄11", aliases: ["渭庄11号楼","渭庄11栋","渭庄11号"], location: "宿舍区" },
  { id: "weizhuang-12", zone: "中区", name: "渭庄12", aliases: ["渭庄12号楼","渭庄12栋","渭庄12号"], location: "宿舍区" },
  { id: "weizhuang-13", zone: "中区", name: "渭庄13", aliases: ["渭庄13号楼","渭庄13栋","渭庄13号"], location: "宿舍区" },
  { id: "weizhuang-14", zone: "中区", name: "渭庄14", aliases: ["渭庄14号楼","渭庄14栋","渭庄14号"], location: "宿舍区" },
  { id: "weizhuang-15", zone: "中区", name: "渭庄15", aliases: ["渭庄15号楼","渭庄15栋","渭庄15号"], location: "宿舍区" },
  { id: "weizhuang-16", zone: "中区", name: "渭庄16", aliases: ["渭庄16号楼","渭庄16栋","渭庄16号"], location: "宿舍区" },
  { id: "weizhuang-17", zone: "中区", name: "渭庄17", aliases: ["渭庄17号楼","渭庄17栋","渭庄17号"], location: "宿舍区" },
  { id: "weizhuang-18", zone: "中区", name: "渭庄18", aliases: ["渭庄18号楼","渭庄18栋","渭庄18号"], location: "宿舍区" },
  { id: "weizhuang-19", zone: "中区", name: "渭庄19", aliases: ["渭庄19号楼","渭庄19栋","渭庄19号"], location: "宿舍区" },
  { id: "weizhuang-20", zone: "中区", name: "渭庄20", aliases: ["渭庄20号楼","渭庄20栋","渭庄20号"], location: "宿舍区" },
  { id: "east-gate", zone: "东区", name: "东门", aliases: ["东区大门"], location: "其他" },
  { id: "east-international-dorm", zone: "东区", name: "留学生宿舍", aliases: ["东区留学生宿舍"], location: "宿舍区" },
  { id: "east-dining", zone: "东区", name: "东区食堂", aliases: ["东区的食堂"], location: "食堂" },
  { id: "east-express", zone: "东区", name: "东区菜鸟驿站（沁园11、12位置）", aliases: ["东区菜鸟驿站"], location: "其他" },
  { id: "east-lake", zone: "东区", name: "沁湖", aliases: ["东区沁湖"], location: "其他" },
  { id: "east-activity", zone: "东区", name: "学生活动中心", aliases: ["东区学生活动中心"], location: "其他" },
  { id: "east-environment", zone: "东区", name: "环境与生物工程学院", aliases: ["东区环境与生物工程学院"], location: "教学楼" },
  { id: "east-art", zone: "东区", name: "工艺美术学院", aliases: [], location: "教学楼" },
  { id: "east-nursing", zone: "东区", name: "护理学院", aliases: ["东区护理学院教学楼"], location: "教学楼" },
  { id: "east-medicine", zone: "东区", name: "基础医学院", aliases: ["东区基础医学院教学楼"], location: "教学楼" },
  { id: "east-pharmacy", zone: "东区", name: "药学与医学技术学院", aliases: ["东区药学与技术学院教学楼"], location: "教学楼" },
  { id: "east-gym", zone: "东区", name: "紫霄体育馆", aliases: ["东区体育馆"], location: "操场" },
  { id: "east-field", zone: "东区", name: "东区操场", aliases: ["东区大操场"], location: "操场" },
  { id: "qinyuan-1", zone: "东区", name: "沁园1", aliases: ["沁园1号楼","沁园1栋","沁园1号"], location: "宿舍区" },
  { id: "qinyuan-2", zone: "东区", name: "沁园2", aliases: ["沁园2号楼","沁园2栋","沁园2号"], location: "宿舍区" },
  { id: "qinyuan-3", zone: "东区", name: "沁园3", aliases: ["沁园3号楼","沁园3栋","沁园3号"], location: "宿舍区" },
  { id: "qinyuan-4", zone: "东区", name: "沁园4", aliases: ["沁园4号楼","沁园4栋","沁园4号"], location: "宿舍区" },
  { id: "qinyuan-5", zone: "东区", name: "沁园5", aliases: ["沁园5号楼","沁园5栋","沁园5号"], location: "宿舍区" },
  { id: "qinyuan-6", zone: "东区", name: "沁园6", aliases: ["沁园6号楼","沁园6栋","沁园6号"], location: "宿舍区" },
  { id: "qinyuan-7", zone: "东区", name: "沁园7", aliases: ["沁园7号楼","沁园7栋","沁园7号"], location: "宿舍区" },
  { id: "qinyuan-8", zone: "东区", name: "沁园8", aliases: ["沁园8号楼","沁园8栋","沁园8号"], location: "宿舍区" },
  { id: "qinyuan-9", zone: "东区", name: "沁园9", aliases: ["沁园9号楼","沁园9栋","沁园9号"], location: "宿舍区" },
  { id: "qinyuan-10", zone: "东区", name: "沁园10", aliases: ["沁园10号楼","沁园10栋","沁园10号"], location: "宿舍区" },
  { id: "qinyuan-11", zone: "东区", name: "沁园11", aliases: ["沁园11号楼","沁园11栋","沁园11号"], location: "宿舍区" },
  { id: "qinyuan-12", zone: "东区", name: "沁园12", aliases: ["沁园12号楼","沁园12栋","沁园12号"], location: "宿舍区" },
  { id: "qinyuan-13", zone: "东区", name: "沁园13", aliases: ["沁园13号楼","沁园13栋","沁园13号"], location: "宿舍区" },
  { id: "qinyuan-14", zone: "东区", name: "沁园14", aliases: ["沁园14号楼","沁园14栋","沁园14号"], location: "宿舍区" },
  { id: "qinyuan-15", zone: "东区", name: "沁园15", aliases: ["沁园15号楼","沁园15栋","沁园15号"], location: "宿舍区" },
  { id: "qinyuan-16", zone: "东区", name: "沁园16", aliases: ["沁园16号楼","沁园16栋","沁园16号"], location: "宿舍区" },
  { id: "qinyuan-17", zone: "东区", name: "沁园17", aliases: ["沁园17号楼","沁园17栋","沁园17号"], location: "宿舍区" },
  { id: "qinyuan-18", zone: "东区", name: "沁园18", aliases: ["沁园18号楼","沁园18栋","沁园18号"], location: "宿舍区" },
] as const satisfies readonly { id: string; zone: CampusZone; name: string; aliases: readonly string[]; location: CampusLocation }[];

export const CAMPUS_PLACES = campusPlaceData.map(place => ({ ...place, label: place.name }));
export type CampusPlaceId = (typeof CAMPUS_PLACES)[number]["id"];

export function campusPlace(id: unknown) {
  return CAMPUS_PLACES.find(point => point.id === id);
}

export function findCampusLandmark(text: string) {
  const normalized = text.normalize("NFKC").replace(/\s+/gu, "");
  const candidates = CAMPUS_PLACES.flatMap(place => [place.name, ...place.aliases].map(alias => ({ place, alias: alias.normalize("NFKC").replace(/\s+/gu, "") })));
  candidates.sort((a, b) => b.alias.length - a.alias.length);
  return candidates.find(({ alias }) => {
    const index = normalized.indexOf(alias);
    return index >= 0 && (!/\d$/u.test(alias) || !/\d/u.test(normalized[index + alias.length] ?? ""));
  });
}

export function legacyDemoPlace(id: string, existing?: CampusPlaceId): CampusPlaceId | undefined {
  const mapping: Record<string, CampusPlaceId> = { "demo-found-keys": "qinyuan-6", "demo-lost-keys": "qinyuan-6", "demo-lost-scarf": "qinyuan-12" };
  return mapping[id] ?? campusPlace(existing)?.id;
}

export interface PublicItem {
  id: string;
  type: PostType;
  title: string;
  description: string;
  category: ItemCategory;
  location: CampusLocation;
  campusPlaceId?: CampusPlaceId;
  locationDetail?: string;
  occurredAt: string;
  color: string;
  tags: string[];
  imageUrl?: string;
  status: ItemStatus;
  isDemo: boolean;
  canVerify: boolean;
  createdAt: string;
  updatedAt: string;
}

// Item in the API documentation is always the public representation.
export type Item = PublicItem;

export function formatItemLocation(item: Pick<PublicItem, "campusPlaceId" | "location" | "locationDetail">): string {
  return [campusPlace(item.campusPlaceId)?.label ?? item.location, item.locationDetail].filter(Boolean).join(" · ");
}

// Server storage only. Route handlers return the nested public item.
export interface StoredItem {
  item: PublicItem;
  ownerId?: string;
  embedding?: number[];
  hasReportedTime?: boolean;
  secretHint?: string;
  contactInfo?: string;
  privatePlace?: string;
  privateTime?: string;
  firstMatchedAt?: string;
}

export interface CreateItemInput {
  type: PostType;
  title: string;
  description: string;
  category: ItemCategory;
  location: CampusLocation;
  campusPlaceId?: CampusPlaceId;
  locationDetail?: string;
  occurredAt?: string;
  color?: string;
  tags?: string[];
  imageUrl?: string;
  secretHint?: string;
  contactInfo?: string;
  privatePlace?: string;
  privateTime?: string;
}

export interface ItemsQuery {
  type?: PostType;
  location?: CampusLocation;
  campusPlaceId?: CampusPlaceId;
  category?: ItemCategory;
  status?: ItemStatus;
  q?: string;
}

export interface ItemListResponse {
  items: Item[];
  total: number;
}

export interface ItemResponse {
  item: Item;
}

export interface UpdateItemInput {
  status: ItemStatus;
}

export interface AnalyzeImageInput {
  imageBase64?: string;
  description?: string;
}

export interface AnalyzeImageResult {
  title: string;
  category: ItemCategory;
  color: string;
  tags: string[];
  suggestedSecretHint: string;
  usedMock: boolean;
}

export type MatchInput =
  | { itemId: string }
  | { description?: string; imageBase64?: string; targetType?: PostType };

export interface DiscoveryMatch {
  item: Item;
  score: number;
  method: "embedding" | "tags";
  vector?: number;
  tags?: number;
  category?: number;
  location?: number;
  time?: number;
  reason: string;
}

export interface MatchResult {
  matches: DiscoveryMatch[];
  usedMock: boolean;
  targetType?: PostType;
}

export interface VerifyGenerateInput {
  action: "generate";
  itemId: string;
}

export interface VerifyGenerateResult {
  questions: string[];
  usedMock: boolean;
}

export interface VerifyCheckInput {
  action: "check";
  itemId: string;
  answers: string[];
}

export type VerifyInput = VerifyGenerateInput | VerifyCheckInput;

export interface VerifyCheckResult {
  passed: boolean;
  feedback: string;
  contactInfo?: string;
  itemStatus?: ItemStatus;
  usedMock: boolean;
}

export const CLAIM_STATUSES = ["pending", "approved", "rejected"] as const;
export const MIN_CLAIM_EVIDENCE_LENGTH = 12;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];
export type ClaimMethod = "automatic" | "manual";
export type ClaimReviewerRole = Extract<DemoRole, "finder" | "admin">;

export interface Claim {
  id: string;
  itemId: string;
  claimantName: string;
  passed: boolean;
  status: ClaimStatus;
  method?: ClaimMethod;
  createdAt: string;
  updatedAt: string;
}

interface ClaimApplicant {
  itemId: string;
  claimantName: string;
}

export type CreateClaimInput = ClaimApplicant & (
  | { method?: "automatic"; answers: string[] }
  | { method: "manual"; evidence: string }
);

export interface ClaimStatusResponse {
  claim: Claim;
  itemStatus: ItemStatus;
}

export interface CreateClaimResponse {
  claim: Claim;
  passed: boolean;
}

export interface ClaimListResponse {
  claims: Claim[];
  total: number;
}

export interface ClaimForReview extends Claim {
  evidence?: string;
}

export interface ClaimReviewListResponse {
  claims: ClaimForReview[];
  total: number;
}

export type ClaimReviewAction = "confirm" | "reject";

export interface ClaimReviewResponse {
  claim: Claim;
  item: PublicItem;
}

export interface StatsSummary {
  totalItems: number;
  resolvedCount: number;
  resolveRate: number;
  averageMatchDurationMs: number | null;
  byLocation: Record<CampusLocation, number>;
  byCategory: Record<ItemCategory, number>;
}

export interface HealthStatus {
  ok: true;
  itemsCount: number;
  embeddedCount: number;
  openCount: number;
  resolvedCount: number;
  zhipuConfigured: boolean;
  dashscopeConfigured: boolean;
  resetEnabled: boolean;
  storageMode: "file" | "memory";
}

export interface ResetDemoResult {
  reset: true;
  totalItems: number;
}

export interface AdminDiagnostics {
  storage: {
    engine: "sqlite" | "json" | "memory";
    schemaVersion: number;
    journalMode?: string;
  };
  tables: Record<string, number>;
  jobs: {
    pending: number;
    running: number;
    completed: number;
    failed: number;
  };
  telemetry: {
    uptimeSec: number;
    http: {
      totalRequests: number;
      error4xx: number;
      error5xx: number;
      p50Ms: number;
      p95Ms: number;
      avgMs: number;
    };
    ai: {
      zhipu: { calls: number; success: number; fallback: number; avgLatencyMs: number };
      dashscope: { calls: number; success: number; fallback: number; avgLatencyMs: number };
    };
    match: {
      runs: number;
      avgLatencyMs: number;
      avgHits: number;
    };
  };
  recentAudits: Array<{
    id: number;
    requestId: string;
    actorRole: string;
    action: string;
    resourceType: string;
    resourceId: string;
    outcome: "success" | "denied" | "failed";
    createdAt: string;
  }>;
}

export interface ApiErrorResponse {
  error: { code: string; message: string; requestId?: string };
}
