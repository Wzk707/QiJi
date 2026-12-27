// 旧认领 review JSON 兼容结构，仅用于历史数据读取与迁移校验。
export interface ClaimRound {
  id: string;
  question: string;
  reply?: string;
}

// 旧认领 review JSON 兼容结构，仅用于历史数据读取与迁移校验。
export interface ClaimBrief {
  summary: string;
  publicMatches: string[];
  suggestions: string[];
}

// 历史命名；当前仍为站内通知持久化结构，勿按旧认领代码删除。
export interface ClaimNotice {
  id: string;
  itemId: string;
  title: string;
  text: string;
  createdAt: string;
}
