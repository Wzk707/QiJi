import { randomInt, randomUUID } from "node:crypto";
import { ApiError } from "@/app/api/_http";
import { findItem } from "@/app/api/_items";
import { localClaimBrief, summarizeClaim } from "@/lib/ai/claim-brief";
import type { ClaimBrief, ClaimInput, ClaimProgress, FinderInput, MyCampus } from "@/types/claim";
import type { StoredItem } from "@/types/api";
import { getActorPointsFromLedger, readDatabase, updateDatabase, type Database, type StoredClaim, type UpdateDatabaseOptions } from "./store";
import { containsPrivateClue, privateClues, publicItem } from "./public-item";

function isUnclaimedDemoReview(claim: StoredClaim) {
  return claim.id === "demo-claim-card-review"
    && claim.status === "pending"
    && claim.finderId === "demo:finder"
    && claim.applicantId === "demo:loser";
}

function bindDemoReview(database: Database, claim: StoredClaim, session: string) {
  if (!isUnclaimedDemoReview(claim)) return;
  claim.finderId = `${session}:finder`;
  claim.applicantId = `${session}:loser`;
  const seedNotice = database.claimNotices?.find(
    entry => entry.id === "demo-notice-card-review" && entry.recipient === "demo:finder",
  );
  if (seedNotice) seedNotice.recipient = claim.finderId;
}

function ownedClaim(database: Database, itemId: string, applicantId: string) {
  return database.claims.find(claim => claim.itemId === itemId
    && (claim.applicantId === applicantId || isUnclaimedDemoReview(claim)));
}

function notice(database: Database, record: StoredItem, recipient: string | undefined, text: string) {
  if (!recipient) return;
  (database.claimNotices ??= []).push({
    id: randomUUID(), recipient, itemId: record.item.id, title: publicItem(record).title, text, createdAt: new Date().toISOString(),
  });
}

function reviewPhase(claim: StoredClaim): MyCampus["myClaims"][number]["phase"] {
  if (claim.resolvedAt) return "resolved";
  if (claim.status !== "pending") return claim.status;
  const last = claim.review?.rounds?.at(-1);
  return last && !last.reply ? "follow_up" : "pending";
}

function phase(record: StoredItem, claim?: StoredClaim): ClaimProgress["phase"] {
  if (claim?.resolvedAt) return "resolved";
  if (claim?.status === "approved" && claim.method === "manual") return "approved";
  if (claim?.status === "rejected") return "rejected";
  if (record.item.type !== "found" || record.item.status === "claimed" || record.item.status === "resolved") return "unavailable";
  if (!claim?.evidence) return "ready";
  return reviewPhase(claim);
}

function progress(record: StoredItem, claim?: StoredClaim): ClaimProgress {
  const current = phase(record, claim);
  const approved = claim?.method === "manual" && claim.status === "approved" && (current === "approved" || current === "resolved");
  return {
    phase: current, itemStatus: record.item.status,
    rejectionReason: claim?.review?.reason,
    rounds: claim?.review?.rounds,
    needsContact: Boolean(claim?.evidence && !claim.review?.contact && !claim.resolvedAt && current !== "rejected"),
    contactInfo: approved ? record.contactInfo : undefined,
    handoffCode: current === "approved" ? claim?.review?.code : undefined,
    note: approved ? claim?.note : undefined,
    claimantConfirmed: approved ? Boolean(claim?.claimantConfirmed) : undefined,
    finderConfirmed: approved ? Boolean(claim?.finderConfirmed) : undefined,
  };
}

function newCode() {
  return String(randomInt(10000000, 100000000));
}

function resolveHandoff(database: Database, record: StoredItem, claim: StoredClaim) {
  if (!claim.finderConfirmed || !claim.claimantConfirmed || claim.resolvedAt) return;
  claim.resolvedAt = claim.updatedAt = record.item.updatedAt = new Date().toISOString();
  record.item.status = "resolved";
  const paired = database.items.find(r => r.item.id === claim.review?.lostItemId && r.item.type === "lost" && (r.ownerId === claim.applicantId || (claim.id === "demo-claim-card-review" && r.item.id === "demo-lost-card" && r.item.isDemo)));
  if (paired) { paired.item.status = "resolved"; paired.item.updatedAt = claim.updatedAt; }
  if (claim.review) delete claim.review.code;
  notice(database, record, claim.finderId, "双方已确认交接，拾主积分 +10。");
}

export async function readClaim(itemId: string, applicantId: string) {
  const database = await readDatabase();
  const claim = ownedClaim(database, itemId, applicantId);
  if (claim?.status === "approved" && claim.method === "manual" && !claim.resolvedAt && !claim.review?.code) {
    return updateDatabase(latest => {
      const current = ownedClaim(latest, itemId, applicantId);
      if (current?.status === "approved" && !current.resolvedAt) {
        (current.review ??= {}).code ??= newCode();
      }
      return progress(findItem(latest.items, itemId), current);
    });
  }
  return progress(findItem(database.items, itemId), claim);
}

export async function applyClaim(input: ClaimInput, applicantId: string, session: string, txOptions?: UpdateDatabaseOptions<ClaimProgress>) {
  const snapshot = await readDatabase();
  const record = findItem(snapshot.items, input.itemId);
  const previous = ownedClaim(snapshot, input.itemId, applicantId);
  const current = phase(record, previous);
  const last = previous?.review?.rounds?.at(-1);
  const evidence = input.action === "submit" ? input.evidence : previous?.evidence;
  const statement = input.action === "reply" ? input.reply : input.action === "submit" ? input.evidence : undefined;
  if (statement && (containsPrivateClue(statement, [record.contactInfo ?? "", previous?.review?.contact ?? "",
    input.action === "submit" ? input.contactInfo : ""]) || /(?:^|\D)1\d{10}(?!\d)/u.test(statement))) {
    throw new ApiError(400, "claim_contact_in_statement", "请把联系方式只填在私密联系方式栏。");
  }
  let brief: ClaimBrief | undefined;
  if (evidence && ((input.action === "submit" && (current === "ready" || current === "rejected")) ||
    (input.action === "reply" && current === "follow_up" && last?.id === input.roundId))) {
    const rounds = input.action === "reply" ? previous?.review?.rounds ?? [] : [];
    const nextRounds = input.action === "reply" ? rounds.map(round => round.id === input.roundId ? { ...round, reply: input.reply } : round) : rounds;
    brief = await summarizeClaim(evidence, publicItem(record), nextRounds);
  }

  return updateDatabase(database => {
    const item = findItem(database.items, input.itemId);
    let claim = ownedClaim(database, input.itemId, applicantId);
    if (claim && isUnclaimedDemoReview(claim)) bindDemoReview(database, claim, session);
    const state = phase(item, claim);
    if (input.action === "submit") {
      if (claim?.evidence && !claim.review?.contact && ["pending", "follow_up", "approved"].includes(state)) {

        (claim.review ??= {}).contact = input.contactInfo;
      } else {
        if (!(state === "ready" || (state === "rejected" && ["open", "verifying"].includes(item.item.status))) || !brief) throw new ApiError(409, "claim_unavailable", "已有申请，或该物品当前不可认领。");
        if (!claim) {
          const now = new Date().toISOString();
          claim = {
            id: randomUUID(), itemId: item.item.id, claimantName: "失主", passed: false, status: "pending",
            applicantId, finderId: item.ownerId ?? (item.item.isDemo ? session + ":finder" : undefined),
            createdAt: now, updatedAt: now,
          };
          database.claims.push(claim);
        }

        claim.status = "pending";
        claim.method = "manual";
        claim.evidence = input.evidence;
        if (input.lostItemId && !database.items.some(r => r.item.id === input.lostItemId && r.ownerId === applicantId && r.item.type === "lost" && r.item.status === "open")) throw new ApiError(409, "lost_post_unavailable", "请选择自己的待找回寻物启事。");
        claim.review = { contact: input.contactInfo, brief, rounds: [], lostItemId: input.lostItemId };
        notice(database, item, claim.finderId, "有新的认领申请，请复核。");
      }
    } else if (input.action === "contact") {
      if (!claim || !["pending", "follow_up"].includes(state)) throw new ApiError(409, "claim_closed", "当前无法修改联系方式。");
      (claim.review ??= {}).contact = input.contactInfo;
    } else if (input.action === "reply") {
      const round = claim?.review?.rounds?.at(-1);
      if (state !== "follow_up" || !claim || !round || round.id !== input.roundId || !brief) {
        throw new ApiError(409, "claim_question_changed", "追问已更新，请刷新后再回复。");
      }
      round.reply = input.reply;
      claim.review!.brief = brief;
      notice(database, item, claim.finderId, "失主回复了追问，请继续复核。");
    } else {
      if (!claim || !["approved", "resolved"].includes(state)) {
        throw new ApiError(403, "claim_required", "请等待拾主通过认领。");
      }
      if (input.action === "note") {
        if (state !== "approved" || claim.note) throw new ApiError(409, "note_exists", "不能再添加交接留言。");
        claim.note = input.note;
        notice(database, item, claim.finderId, "失主留下了一条交接留言。");
      } else if (state === "approved") {
        if (!claim.finderConfirmed) throw new ApiError(409, "handoff_code_required", "请先由拾主核对交接码。");
        claim.claimantConfirmed = true;
        resolveHandoff(database, item, claim);
      }
    }
    if (claim) claim.updatedAt = new Date().toISOString();
    return progress(item, claim);
  }, txOptions);
}

export async function finderUpdate(
  claimId: string, input: FinderInput, finderId: string,
  txOptions?: UpdateDatabaseOptions<{ item: StoredItem["item"] }>,
) {
  return updateDatabase(database => {
    const claim = database.claims.find(candidate => candidate.id === claimId
      && (candidate.finderId === finderId || isUnclaimedDemoReview(candidate)));
    if (!claim) throw new ApiError(404, "claim_not_found", "找不到这条认领申请。");
    if (isUnclaimedDemoReview(claim) && finderId.endsWith(":finder")) {
      bindDemoReview(database, claim, finderId.slice(0, -":finder".length));
    }
    const record = findItem(database.items, claim.itemId);
    if (record.ownerId && record.ownerId !== finderId) throw new ApiError(404, "claim_not_found", "找不到这条认领申请。");

    const state = phase(record, claim);
    const review = claim.review ??= {};
    if (input.action === "handed") {
      if (state === "resolved") return { item: publicItem(record) };
      if (state !== "approved" || !review.code || input.code !== review.code) {
        throw new ApiError(409, "handoff_code_invalid", "交接码不正确或当前无法确认交接。");
      }
      if (claim.finderConfirmed) return { item: publicItem(record) };
      claim.finderConfirmed = true;
      notice(database, record, claim.applicantId, "拾主已核对交接码，请确认收到物品。");
    } else {
      if (!claim.evidence || (state !== "pending" && !(state === "follow_up" && input.action === "reject"))) {
        throw new ApiError(409, "claim_closed", "请等待失主回复，或刷新申请状态。");
      }
      if (input.action === "ask") {
        const rounds = review.rounds ??= [];
        if (rounds.length >= 20) throw new ApiError(409, "claim_round_limit", "已达到追问上限，请作出裁决。");
        if (containsPrivateClue(input.question, [...privateClues(record), record.contactInfo ?? "", review.contact ?? ""])) {
          throw new ApiError(400, "claim_question_private", "追问不能包含验证答案或联系方式。");
        }
        rounds.push({ id: randomUUID(), question: input.question });
        notice(database, record, claim.applicantId, "拾主发来一条追问，请回复。");
      } else if (input.action === "reject") {
        if (input.reason && containsPrivateClue(input.reason, [...privateClues(record), record.contactInfo ?? "", review.contact ?? ""])) throw new ApiError(400, "private_reason", "理由中请勿包含验证答案或联系方式。");
        review.reason = input.reason;
        claim.status = "rejected";
        notice(database, record, claim.applicantId, "拾主拒绝了你的认领申请。");
      } else {
        if (!review.contact) throw new ApiError(409, "claim_contact_required", "请等待失主补充私密联系方式。");
        claim.status = "approved";
        claim.method = "manual";
        claim.passed = true;
        review.code = newCode();
        record.item.status = "claimed";
        record.item.updatedAt = new Date().toISOString();
        for (const other of database.claims) {
          if (other.id === claim.id || other.itemId !== claim.itemId || other.status !== "pending") continue;
          other.status = "rejected";
          notice(database, record, other.applicantId, "这件物品已有认领结果，你的申请已结束。");
        }
        notice(database, record, claim.applicantId, "拾主通过了你的认领申请，请查看联系方式和交接码。");
      }
    }
    claim.updatedAt = new Date().toISOString();
    resolveHandoff(database, record, claim);
    return { item: publicItem(record) };
  }, txOptions);
}

export async function myCampus(id: string, role: string): Promise<MyCampus> {
  const database = await readDatabase();
  const items = new Map(database.items.map(record => [record.item.id, publicItem(record)]));
  const owned = new Map(database.items.filter(({ ownerId }) => ownerId === id).map(record => [record.item.id, publicItem(record)]));
  if (role === "finder") {
    for (const record of database.items) {
      const item = publicItem(record);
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
    const unclaimedDemo = isUnclaimedDemoReview(claim);
    const belongsToApplicant = claim.applicantId === id || (role === "loser" && unclaimedDemo);
    if (belongsToApplicant && activeManualOrDecided) {
      myClaims.push({
        id: claim.id, item, rejectionReason: claim.review?.reason, phase: reviewPhase(claim), evidence: claim.evidence, note: claim.note, rounds: claim.review?.rounds,
        claimantConfirmed: claim.claimantConfirmed, finderConfirmed: claim.finderConfirmed,
      });
    }
    const belongsToFinder = claim.finderId === id || (role === "finder" && unclaimedDemo);
    if (belongsToFinder && activeManualOrDecided) {
      if (claim.resolvedAt && claim.finderId === id) points += 10;
      if (item.isDemo) owned.set(item.id, item);
      const fallbackBrief = claim.evidence ? localClaimBrief(claim.evidence, item) : undefined;
      const storedBrief = claim.review?.brief;
      reviews.push({
        id: claim.id, item, rejectionReason: claim.review?.reason, phase: reviewPhase(claim), evidence: claim.evidence, note: claim.note,
        rounds: claim.review?.rounds, needsContact: !claim.review?.contact,
        brief: fallbackBrief ? {
          summary: storedBrief?.summary || fallbackBrief.summary,
          publicMatches: storedBrief?.publicMatches ?? fallbackBrief.publicMatches,
          suggestions: storedBrief?.suggestions?.length ? storedBrief.suggestions : fallbackBrief.suggestions,
        } : undefined,
        verificationDetails: privateClues(findItem(database.items, claim.itemId)),
        contactInfo: claim.status === "approved" && claim.method === "manual" ? claim.review?.contact : undefined,
        claimantConfirmed: claim.claimantConfirmed, finderConfirmed: claim.finderConfirmed,
      });
    }
  }
  const awaitingReview = new Set(reviews.filter(entry => entry.phase === "pending").map(entry => entry.item.id));
  const notifications = (database.claimNotices ?? [])
    .filter(entry => role !== "finder" || !/请.*复核|人工认领复核申请/u.test(entry.text) || awaitingReview.has(entry.itemId))
    .filter(entry => entry.recipient === (role === "admin" ? "admin" : id)
      || (role === "finder" && entry.id === "demo-notice-card-review" && entry.recipient === "demo:finder"))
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
