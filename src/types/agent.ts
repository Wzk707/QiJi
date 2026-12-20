import type { DiscoveryMatch, ItemCategory } from "./api";

export const AGENT_FIELDS = ["item", "features", "place", "time"] as const;
export type AgentField = (typeof AGENT_FIELDS)[number];

export interface AgentDetails {
  item?: string;
  features?: string;
  color?: string;
  place?: string;
  time?: string;
  category?: ItemCategory;
}

export interface AgentDraft {
  details: AgentDetails;
  asked: AgentField[];
  pending?: AgentField;
}

export interface AgentTurnInput {
  id: string;
  draft: AgentDraft;
  message?: string;
  imageBase64?: string;
}

export interface AgentTask {
  id: string;
  details: AgentDetails;
  initial: DiscoveryMatch[];
  updates: DiscoveryMatch[];
}

export interface AgentTurnResult {
  draft: AgentDraft;
  reply: string;
  task?: AgentTask;
}
