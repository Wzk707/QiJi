import type { ItemStatus, PublicItem } from "./api";

export const MAX_CLAIM_FAILURES = 3;
export type ClaimPhase = "ready" | "answering" | "manual" | "pending" | "approved" | "rejected" | "resolved" | "unavailable";

export interface ClaimProgress {
  phase: ClaimPhase;
  itemStatus: ItemStatus;
  failures: number;
  score?: number;
  question?: { text: string; options?: string[]; number: number; total: number; round: string };
  remaining?: number;
  contactInfo?: string;
  note?: string;
  claimantConfirmed?: boolean;
  finderConfirmed?: boolean;
}

export interface ClaimReviewEntry {
  id: string;
  item: PublicItem;
  phase: "pending" | "approved" | "rejected" | "resolved";
  evidence?: string;
  note?: string;
  claimantConfirmed?: boolean;
  finderConfirmed?: boolean;
}

export interface ClaimNotice {
  id: string;
  itemId: string;
  title: string;
  text: string;
  createdAt: string;
}

export interface MyCampus {
  posts: PublicItem[];
  myClaims: ClaimReviewEntry[];
  reviews: ClaimReviewEntry[];
  notifications: ClaimNotice[];
  points: number;
}

export type ClaimInput =
  | { action: "start" | "received"; itemId: string }
  | { action: "answer"; itemId: string; answer: string; number: number; round: string }
  | { action: "manual"; itemId: string; evidence: string }
  | { action: "note"; itemId: string; note: string };

export type FinderAction = "approve" | "reject" | "handed";
