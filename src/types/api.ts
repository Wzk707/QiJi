export const POST_TYPES = ["lost", "found"] as const;
export const ITEM_STATUSES = ["open", "verifying", "claimed", "resolved"] as const;
export const ITEM_CATEGORIES = ["电子数码", "证件卡包", "生活用品", "书籍文具", "衣物饰品", "其他"] as const;
export const CAMPUS_LOCATIONS = ["图书馆", "教学楼", "食堂", "操场", "宿舍区", "其他"] as const;

export type PostType = (typeof POST_TYPES)[number];
export type ItemStatus = (typeof ITEM_STATUSES)[number];
export type DemoRole = "loser" | "finder" | "admin";
export type ItemCategory = (typeof ITEM_CATEGORIES)[number];
export type CampusLocation = (typeof CAMPUS_LOCATIONS)[number];

type CampusPlace = {
  id: string;
  zone: "central" | "east";
  label: string;
  location: CampusLocation;
};

export const CAMPUS_PLACES = [
  { id: "library", zone: "central", label: "李文正图书馆", location: "图书馆" },
  { id: "central-field", zone: "central", label: "渭庄大操场", location: "操场" },
  { id: "weizhuang-dorm", zone: "central", label: "渭庄宿舍区", location: "宿舍区" },
  { id: "weizhuang-dining", zone: "central", label: "渭庄食堂", location: "食堂" },
  { id: "hongwen", zone: "central", label: "弘文楼（中六）", location: "教学楼" },
  { id: "central-plaza", zone: "central", label: "大爱广场", location: "其他" },
  { id: "south-gate", zone: "central", label: "南门", location: "其他" },
  { id: "linlu-dorm", zone: "central", label: "林庐宿舍区", location: "宿舍区" },
  { id: "service-center", zone: "central", label: "莆田学院校园服务中心", location: "其他" },
  { id: "linlu-dining", zone: "central", label: "林庐食堂", location: "食堂" },
  { id: "engineering", zone: "central", label: "机电楼", location: "教学楼" },
  { id: "east-dining", zone: "east", label: "东区食堂", location: "食堂" },
  { id: "east-dorm-west", zone: "east", label: "东区宿舍 1–9 栋", location: "宿舍区" },
  { id: "east-dorm-middle", zone: "east", label: "东区宿舍 10–14 栋", location: "宿舍区" },
  { id: "east-dorm-east", zone: "east", label: "东区宿舍 15–17 栋", location: "宿舍区" },
  { id: "east-international-dorm", zone: "east", label: "东区留学生宿舍", location: "宿舍区" },
  { id: "east-environment", zone: "east", label: "东区环境与生物工程学院", location: "教学楼" },
  { id: "east-lake", zone: "east", label: "东区沁湖", location: "其他" },
  { id: "east-nursing", zone: "east", label: "东区护理学院教学楼", location: "教学楼" },
  { id: "east-medicine", zone: "east", label: "东区基础医学院教学楼", location: "教学楼" },
  { id: "east-pharmacy", zone: "east", label: "东区药学与技术学院教学楼", location: "教学楼" },
  { id: "east-field", zone: "east", label: "东区操场", location: "操场" },
  { id: "east-gym", zone: "east", label: "东区体育馆", location: "操场" },
  { id: "east-gate", zone: "east", label: "东区大门", location: "其他" },
] as const satisfies readonly CampusPlace[];

export type CampusPlaceId = (typeof CAMPUS_PLACES)[number]["id"];

export function campusPlace(id: unknown) {
  return CAMPUS_PLACES.find((point) => point.id === id);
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
  limit?: number;
  cursor?: string;
}

export const ITEM_PAGE_SIZE = 24;

export interface ItemListResponse {
  items: Item[];
  total: number;
  hasMore?: boolean;
  nextCursor?: string | null;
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
