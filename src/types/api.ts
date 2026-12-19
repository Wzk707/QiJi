export const POST_TYPES = ["lost", "found"] as const;
export const ITEM_STATUSES = ["open", "verifying", "resolved"] as const;
export const ITEM_CATEGORIES = ["电子数码", "证件卡包", "生活用品", "书籍文具", "衣物饰品", "其他"] as const;
export const CAMPUS_LOCATIONS = ["图书馆", "教学楼", "食堂", "操场", "宿舍区", "其他"] as const;

export type PostType = (typeof POST_TYPES)[number];
export type ItemStatus = (typeof ITEM_STATUSES)[number];
export type DemoRole = "loser" | "finder" | "admin";
export type ItemCategory = (typeof ITEM_CATEGORIES)[number];
export type CampusLocation = (typeof CAMPUS_LOCATIONS)[number];

export interface PublicItem {
  id: string;
  type: PostType;
  title: string;
  description: string;
  category: ItemCategory;
  location: CampusLocation;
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
