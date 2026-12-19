export const POST_TYPES = ["lost", "found"] as const;
export const ITEM_STATUSES = ["open", "verifying", "resolved"] as const;
export const ITEM_CATEGORIES = ["电子数码", "证件卡包", "生活用品", "书籍文具", "衣物饰品", "其他"] as const;
export const CAMPUS_LOCATIONS = ["图书馆", "教学楼", "食堂", "操场", "宿舍区", "其他"] as const;

export type PostType = (typeof POST_TYPES)[number];
export type ItemStatus = (typeof ITEM_STATUSES)[number];
export type DemoRole = "loser" | "finder" | "admin";
export type ItemCategory = (typeof ITEM_CATEGORIES)[number];
export type CampusLocation = (typeof CAMPUS_LOCATIONS)[number];

type CampusMapPoint = {
  id: string;
  map: "central" | "east";
  label: string;
  location: CampusLocation;
  x: number;
  y: number;
};

// x/y are percentages of the supplied illustrations, not geographic coordinates.
export const CAMPUS_MAP_POINTS = [
  { id: "library", map: "central", label: "李文正图书馆", location: "图书馆", x: 80, y: 32 },
  { id: "central-field", map: "central", label: "渭庄大操场", location: "操场", x: 72, y: 12 },
  { id: "weizhuang-dorm", map: "central", label: "渭庄宿舍区", location: "宿舍区", x: 61, y: 22 },
  { id: "weizhuang-dining", map: "central", label: "渭庄食堂", location: "食堂", x: 51, y: 39 },
  { id: "hongwen", map: "central", label: "弘文楼（中六）", location: "教学楼", x: 60, y: 46 },
  { id: "central-plaza", map: "central", label: "大爱广场", location: "其他", x: 87, y: 47 },
  { id: "south-gate", map: "central", label: "南门", location: "其他", x: 92, y: 57 },
  { id: "linlu-dorm", map: "central", label: "林庐宿舍区", location: "宿舍区", x: 15, y: 63 },
  { id: "service-center", map: "central", label: "莆田学院校园服务中心", location: "其他", x: 8, y: 74 },
  { id: "linlu-dining", map: "central", label: "林庐食堂", location: "食堂", x: 18, y: 75 },
  { id: "engineering", map: "central", label: "机电楼", location: "教学楼", x: 27, y: 86 },
  { id: "east-dining", map: "east", label: "东区食堂", location: "食堂", x: 60, y: 29 },
  { id: "east-dorm-west", map: "east", label: "东区宿舍 1–9 栋", location: "宿舍区", x: 23, y: 45 },
  { id: "east-dorm-middle", map: "east", label: "东区宿舍 10–14 栋", location: "宿舍区", x: 44, y: 28 },
  { id: "east-dorm-east", map: "east", label: "东区宿舍 15–17 栋", location: "宿舍区", x: 76, y: 30 },
  { id: "east-international-dorm", map: "east", label: "东区留学生宿舍", location: "宿舍区", x: 63, y: 16 },
  { id: "east-environment", map: "east", label: "东区环境与生物工程学院", location: "教学楼", x: 80, y: 45 },
  { id: "east-lake", map: "east", label: "东区沁湖", location: "其他", x: 59, y: 52 },
  { id: "east-nursing", map: "east", label: "东区护理学院教学楼", location: "教学楼", x: 56, y: 65 },
  { id: "east-medicine", map: "east", label: "东区基础医学院教学楼", location: "教学楼", x: 42, y: 70 },
  { id: "east-pharmacy", map: "east", label: "东区药学与技术学院教学楼", location: "教学楼", x: 70, y: 71 },
  { id: "east-field", map: "east", label: "东区操场", location: "操场", x: 15, y: 89 },
  { id: "east-gym", map: "east", label: "东区体育馆", location: "操场", x: 39, y: 87 },
  { id: "east-gate", map: "east", label: "东区大门", location: "其他", x: 56, y: 94 },
] as const satisfies readonly CampusMapPoint[];

export type CampusPlaceId = (typeof CAMPUS_MAP_POINTS)[number]["id"];

export function campusPlace(id: unknown) {
  return CAMPUS_MAP_POINTS.find((point) => point.id === id);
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
  secretHint?: string;
  contactInfo?: string;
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
}

export interface ItemsQuery {
  type?: PostType;
  location?: CampusLocation;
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

export interface MatchInput {
  itemId: string;
}

export interface MatchResult {
  matches: Array<{ item: Item; score: number; reason: string }>;
  usedMock: boolean;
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

export interface ResetDemoResult {
  reset: true;
  totalItems: number;
}

export interface ApiErrorResponse {
  error: { code: string; message: string };
}
