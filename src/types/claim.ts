import type { ItemStatus, PublicItem } from "./api";

export type ClaimPhase = "ready" | "follow_up" | "pending" | "approved" | "rejected" | "resolved" | "unavailable";

export interface ClaimProgress {
  phase: ClaimPhase;
  itemStatus: ItemStatus;
  rounds?: ClaimRound[];
  rejectionReason?: string;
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
  phase: Extract<ClaimPhase, "pending" | "follow_up" | "approved" | "rejected" | "resolved">;
  evidence?: string;
  brief?: ClaimBrief;
  rounds?: ClaimRound[];
  verificationDetails?: string[];
  contactInfo?: string;
  rejectionReason?: string;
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
  | { action: "contact"; itemId: string; contactInfo: string }
  | { action: "received"; itemId: string }
  | { action: "reply"; itemId: string; reply: string; roundId: string }
  | { action: "submit"; lostItemId?: string; itemId: string; evidence: string; contactInfo: string }
  | { action: "note"; itemId: string; note: string };

export type FinderAction = "approve" | "reject" | "ask" | "handed";
export type FinderInput =
  | { action: "approve" }
  | { action: "reject"; reason?: string }
  | { action: "ask"; question: string }
  | { action: "handed"; code: string };
