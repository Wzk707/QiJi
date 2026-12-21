import { randomUUID } from "node:crypto";
import { ApiError } from "@/app/api/_http";
import { findItem } from "@/app/api/_items";
import { gradeClaim, makeClaimQuestions } from "@/lib/ai/claim-verification";
import { MAX_CLAIM_FAILURES, type ClaimInput, type ClaimProgress, type FinderAction, type MyCampus } from "@/types/claim";
import type { StoredItem } from "@/types/api";
import { getActorPointsFromLedger, readDatabase, updateDatabase, type Database, type StoredClaim, type UpdateDatabaseOptions } from "./store";
import { privateVerification } from "./verification";

function sessionOf(actorId: string) {
  return actorId.replace(/:(?:loser|finder|admin)$/u, "");
}

function ownedClaim(database: Database, itemId: string, applicantId: string) {
  const exact = database.claims.find(claim => claim.itemId === itemId && claim.applicantId === applicantId);
  if (exact) return exact;
  const sessionFinder = `${sessionOf(applicantId)}:finder`;
  return database.claims.find(claim =>
    claim.itemId === itemId
    && claim.applicantId === "demo:loser"
    && (claim.finderId === "demo:finder" || claim.finderId === sessionFinder));
}

function notice(database: Database, record: StoredItem, recipient: string, text: string) {
  (database.claimNotices ??= []).push({
    id: randomUUID(), recipient, itemId: record.item.id, title: record.item.title, text, createdAt: new Date().toISOString(),
  });
}

function phase(record: StoredItem, claim?: StoredClaim): ClaimProgress["phase"] {
  if (claim?.resolvedAt) return "resolved";
  if (claim?.status === "approved") return "approved";
  if (claim?.status === "rejected") return "rejected";
  if (record.item.type !== "found" || record.item.status === "claimed" || record.item.status === "resolved") return "unavailable";
  if (claim?.method === "manual") return claim.evidence ? "pending" : "manual";
  return claim?.round ? "answering" : "ready";
}

function progress(record: StoredItem, claim?: StoredClaim): ClaimProgress {
  const current = phase(record, claim);
  const failures = claim?.failures ?? 0;
  const round = claim?.round;
  const question = current === "answering" ? round?.questions[round.answers.length] : undefined;
  const approved = current === "approved" || current === "resolved";
  return {
    phase: current, itemStatus: record.item.status, failures, remaining: MAX_CLAIM_FAILURES - failures, score: claim?.score,
    question: question && round
      ? {
          text: question.prompt,
          ...(question.options?.length ? { options: question.options } : {}),
          number: round.answers.length + 1,
          total: round.questions.length,
          round: round.id,
        }
      : undefined,
    contactInfo: approved ? record.contactInfo : undefined,
    note: approved ? claim?.note : undefined,
    claimantConfirmed: approved ? Boolean(claim?.claimantConfirmed) : undefined,
    finderConfirmed: approved ? Boolean(claim?.finderConfirmed) : undefined,
  };
}

function requireAvailable(record: StoredItem, claim?: StoredClaim) {
  if (phase(record, claim) === "unavailable") throw new ApiError(409, "claim_unavailable", "这件物品当前无法发起认领。");
}

function sameVerification(before: StoredItem, after: StoredItem) {
  return before.item.createdAt === after.item.createdAt &&
    before.item.imageUrl === after.item.imageUrl &&
    JSON.stringify(privateVerification(before)) === JSON.stringify(privateVerification(after));
}

function addClaim(database: Database, record: StoredItem, applicantId: string, session: string) {
  const now = new Date().toISOString();
  const claim: StoredClaim = {
    id: randomUUID(), itemId: record.item.id, claimantName: "失主", passed: false, status: "pending",
    applicantId, finderId: record.ownerId ?? (record.item.isDemo ? session + ":finder" : undefined),
    createdAt: now, updatedAt: now, failures: 0,
  };
  database.claims.push(claim);
  return claim;
}

function queueManual(database: Database, record: StoredItem, claim: StoredClaim, evidence: string) {
  claim.method = "manual";
  claim.evidence = evidence;
  claim.round = undefined;
  claim.updatedAt = new Date().toISOString();
  if (claim.finderId && evidence) notice(database, record, claim.finderId, "有人提交了认领复核，请查看失主描述。");
}

function approve(database: Database, record: StoredItem, claim: StoredClaim) {
  if (!["open", "verifying"].includes(record.item.status)) {
    throw new ApiError(409, "claim_unavailable", "物品已有认领结果，请刷新。");
  }
  claim.status = "approved";
  claim.passed = true;
  claim.round = undefined;
  record.item.status = "claimed";
  record.item.updatedAt = claim.updatedAt = new Date().toISOString();
  for (const other of database.claims) {
    if (other.id === claim.id || other.itemId !== claim.itemId || other.status !== "pending") continue;
    other.status = "rejected";
    other.round = undefined;
    other.updatedAt = claim.updatedAt;
  }
  if (claim.method === "manual" && claim.applicantId) {
    notice(database, record, claim.applicantId, "拾主通过了你的人工认领申请。");
  } else if (claim.finderId) {
    notice(database, record, claim.finderId, "有人通过验证认领了你的物品");
  }
}

function resolveHandoff(database: Database, record: StoredItem, claim: StoredClaim) {
  if (!claim.finderConfirmed || !claim.claimantConfirmed || claim.resolvedAt) return;
  claim.resolvedAt = claim.updatedAt = record.item.updatedAt = new Date().toISOString();
  record.item.status = "resolved";
  if (claim.finderId) notice(database, record, claim.finderId, "双方已确认交接，拾主积分 +10。");
}

export async function readClaim(itemId: string, applicantId: string) {
  const database = await readDatabase();
  return progress(findItem(database.items, itemId), ownedClaim(database, itemId, applicantId));
}

export async function applyClaim(
  input: ClaimInput,
  applicantId: string,
  session: string,
  txOptions?: UpdateDatabaseOptions<ClaimProgress>,
) {
  const snapshot = await readDatabase();
  const record = findItem(snapshot.items, input.itemId);
  const previous = ownedClaim(snapshot, input.itemId, applicantId);
  requireAvailable(record, previous);

  const questionSet = input.action === "start" && phase(record, previous) === "ready"
    ? await makeClaimQuestions(record, previous?.failures ?? 0) : undefined;
  const round = previous?.round;
  const lastAnswer = input.action === "answer" && round?.id === input.round && round.answers.length + 1 === input.number
    && input.number === round.questions.length ? [...round.answers, input.answer] : undefined;
  const grade = lastAnswer && round ? await gradeClaim(record, round.questions, lastAnswer) : undefined;

  return updateDatabase(database => {
    const recordNow = findItem(database.items, input.itemId);
    let claim = ownedClaim(database, input.itemId, applicantId);
    requireAvailable(recordNow, claim);
    const current = phase(recordNow, claim);
    if (input.action === "start") {
      if (current !== "ready") return progress(recordNow, claim);
      if (!questionSet || (claim?.failures ?? 0) >= MAX_CLAIM_FAILURES) return progress(recordNow, claim);
      if (!sameVerification(record, recordNow)) {
        throw new ApiError(409, "claim_item_changed", "物品线索已更新，请重新开始核验。");
      }
      claim ??= addClaim(database, recordNow, applicantId, session);
      // A concurrent final answer may have consumed the supplied round's variant.
      if (claim.failures !== (previous?.failures ?? 0)) return progress(recordNow, claim);
      claim.round = { id: randomUUID(), questions: questionSet, answers: [] };
    } else if (input.action === "answer") {
      if (!claim?.round || claim.round.id !== input.round || claim.round.answers.length + 1 !== input.number) {
        return progress(recordNow, claim);
      }
      if (!sameVerification(record, recordNow)) {
        claim.round = undefined;
        return progress(recordNow, claim);
      }
      const answers = claim.round.answers;
      if (input.number === claim.round.questions.length && grade === undefined) return progress(recordNow, claim);
      answers.push(input.answer);
      if (grade !== undefined) {
        const scorable = claim.round.questions.filter(question => question.answers.length > 0).length;
        claim.round = undefined;
        claim.score = grade;
        claim.updatedAt = new Date().toISOString();
        if (grade >= 2) {
          claim.method = "automatic";
          approve(database, recordNow, claim);
        } else if (scorable < 2) {
          queueManual(database, recordNow, claim, answers.join("；"));
        } else {
          claim.failures = (claim.failures ?? 0) + 1;
          if (claim.failures >= MAX_CLAIM_FAILURES) {
            queueManual(database, recordNow, claim, answers.join("；"));
            notice(database, recordNow, "admin", "同一失主连续三次未通过认领验证，自动验证已锁定。");
          }
        }
      }
    } else if (input.action === "manual") {
      if (current !== "ready" || (recordNow.item.canVerify && (claim?.failures ?? 0) < 1)) {
        throw new ApiError(409, "manual_unavailable", "请先尝试一次自动验证，或查看已有认领进度。");
      }
      claim ??= addClaim(database, recordNow, applicantId, session);
      queueManual(database, recordNow, claim, input.evidence);
    } else {
      if (!claim || !["approved", "resolved"].includes(current)) {
        throw new ApiError(403, "claim_required", "请先通过认领验证。");
      }
      if (input.action === "note") {
        if (claim.note) throw new ApiError(409, "note_exists", "已经留过一条交接留言。");
        if (claim.applicantId === "demo:loser") claim.applicantId = applicantId;
        if (claim.finderId === "demo:finder") claim.finderId = `${session}:finder`;
        claim.note = input.note;
        if (claim.finderId) notice(database, recordNow, claim.finderId, "失主留下了一条交接留言。");
      } else {
        if (claim.applicantId === "demo:loser") claim.applicantId = applicantId;
        if (claim.finderId === "demo:finder") claim.finderId = `${session}:finder`;
        claim.claimantConfirmed = true;
        resolveHandoff(database, recordNow, claim);
      }
    }
    return progress(recordNow, claim);
  }, txOptions);
}

export async function finderUpdate(
  claimId: string,
  operation: FinderAction,
  finderId: string,
  txOptions?: UpdateDatabaseOptions<{ item: StoredItem["item"] }>,
) {
  return updateDatabase(database => {
    const claim = database.claims.find(candidate =>
      candidate.id === claimId && (candidate.finderId === finderId || candidate.finderId === "demo:finder"));
    if (!claim) throw new ApiError(404, "claim_not_found", "找不到这条认领申请。");
    // Bind the shared demo review claim to the acting browser session so switching to loser completes handoff.
    if (claim.finderId === "demo:finder") {
      claim.finderId = finderId;
      if (claim.applicantId === "demo:loser") {
        claim.applicantId = `${sessionOf(finderId)}:loser`;
      }
    }
    const record = findItem(database.items, claim.itemId);
    if (operation === "handed") {
      if (claim.status !== "approved") throw new ApiError(409, "claim_pending", "请先通过认领复核。");
      claim.finderConfirmed = true;
      resolveHandoff(database, record, claim);
    } else {
      if (claim.status !== "pending" || claim.method !== "manual" || !claim.evidence) {
        throw new ApiError(409, "claim_closed", "这条申请已处理或无需人工复核。");
      }
      if (operation === "approve") approve(database, record, claim);
      else {
        claim.status = "rejected";
        claim.updatedAt = new Date().toISOString();
        if (claim.applicantId) notice(database, record, claim.applicantId, "拾主拒绝了这条人工认领申请。");
      }
    }
    return { item: record.item };
  }, txOptions);
}

export async function myCampus(id: string, role: string): Promise<MyCampus> {
  const database = await readDatabase();
  const items = new Map(database.items.map(({ item }) => [item.id, item]));
  const owned = new Map(database.items.filter(({ ownerId }) => ownerId === id).map(({ item }) => [item.id, item]));
  if (role === "finder") {
    for (const { item } of database.items) {
      if (item.isDemo && item.type === "found" && ["demo-found-umbrella", "demo-found-earbuds", "demo-found-card"].includes(item.id)) {
        owned.set(item.id, item);
      }
    }
  }
  const reviews: MyCampus["reviews"] = [];
  const myClaims: MyCampus["myClaims"] = [];
  let points = 0;
  for (const claim of database.claims) {
    const item = items.get(claim.itemId);
    if (!item) continue;
    const activeManualOrDecided = !(claim.status === "pending" && (claim.method !== "manual" || !claim.evidence));
    const sessionFinder = `${sessionOf(id)}:finder`;
    const belongsToApplicant = claim.applicantId === id
      || (role === "loser" && claim.applicantId === "demo:loser"
        && (claim.finderId === "demo:finder" || claim.finderId === sessionFinder));
    if (belongsToApplicant && activeManualOrDecided) {
      myClaims.push({
        id: claim.id, item, phase: claim.resolvedAt ? "resolved" : claim.status, evidence: claim.evidence, note: claim.note,
        claimantConfirmed: claim.claimantConfirmed, finderConfirmed: claim.finderConfirmed,
      });
    }
    const belongsToFinder = claim.finderId === id || (role === "finder" && claim.finderId === "demo:finder");
    if (belongsToFinder && activeManualOrDecided) {
      if (claim.resolvedAt && claim.finderId === id) points += 10;
      if (item.isDemo) owned.set(item.id, item);
      reviews.push({
        id: claim.id, item, phase: claim.resolvedAt ? "resolved" : claim.status, evidence: claim.evidence, note: claim.note,
        claimantConfirmed: claim.claimantConfirmed, finderConfirmed: claim.finderConfirmed,
      });
    }
  }
  const notifications = (database.claimNotices ?? [])
    .filter(entry => entry.recipient === (role === "admin" ? "admin" : id) || (role === "finder" && entry.recipient === "demo:finder"))
    .reverse().map(({ id, itemId, title, text, createdAt }) => ({ id, itemId, title, text, createdAt }));
  const ledgerPoints = role === "finder" ? getActorPointsFromLedger(id) : undefined;
  return {
    posts: [...owned.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    myClaims: myClaims.reverse(),
    reviews: reviews.reverse(),
    notifications,
    points: ledgerPoints !== undefined ? ledgerPoints : points,
  };
}
