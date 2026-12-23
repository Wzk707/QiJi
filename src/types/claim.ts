import type { ItemStatus, PublicItem } from "./api";

export type ClaimPhase = "ready" | "follow_up" | "pending" | "approved" | "rejected" | "resolved" | "unavailable";

export interface ClaimProgress {
  phase: ClaimPhase;
  itemStatus: ItemStatus;
  rounds?: ClaimRound[];
  needsContact?: boolean;
  handoffCode?: string;
  contactInfo?: string;
  note?: string;
  claimantConfirmed?: boolean;
  finderConfirmed?: boolean;
}

export interface ClaimRound {
  id: string;
  question: string;
  reply?: string;
}

export interface ClaimBrief {
  summary: string;
  publicMatches: string[];
  suggestions: string[];
}

export interface ClaimReviewEntry {
  id: string;
  item: PublicItem;
  phase: "pending" | "approved" | "rejected" | "resolved";
  evidence?: string;
  brief?: ClaimBrief;
  rounds?: ClaimRound[];
  verificationDetails?: string[];
  contactInfo?: string;
  needsContact?: boolean;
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
  | { action: "received"; itemId: string }
  | { action: "reply"; itemId: string; reply: string; roundId: string }
  | { action: "submit"; itemId: string; evidence: string; contactInfo: string }
  | { action: "note"; itemId: string; note: string };

export type FinderAction = "approve" | "reject" | "ask" | "handed";
export type FinderInput =
  | { action: "approve" | "reject" }
  | { action: "ask"; question: string }
  | { action: "handed"; code: string };
