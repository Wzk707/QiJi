"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { campusApi, CampusApiError, getErrorMessage } from "@/lib/api-client";
import { MIN_CLAIM_EVIDENCE_LENGTH } from "@/types/api";
import type { Claim, ClaimForReview, ClaimReviewerRole, ItemStatus, PublicItem, VerifyCheckResult } from "@/types/api";
import { formatCampusDate } from "./item-card";

const evidenceMaxLength = 600;

function receiptStorageKey(itemId: string) {
  return `zhixun-campus:claim:${itemId}`;
}

function storedReceiptId(itemId: string) {
  try {
    return window.sessionStorage.getItem(receiptStorageKey(itemId));
  } catch {
    return null;
  }
}

function saveReceiptId(itemId: string, claimId?: string) {
  try {
    if (claimId) window.sessionStorage.setItem(receiptStorageKey(itemId), claimId);
    else window.sessionStorage.removeItem(receiptStorageKey(itemId));
  } catch {
    // The current page still shows the receipt if browser storage is disabled.
  }
}

async function readReceipt(itemId: string, claimId: string, signal?: AbortSignal) {
  try {
    const result = await campusApi.claimStatus(claimId, signal);
    if (result.claim.itemId === itemId) return result;
  } catch (error) {
    if (!(error instanceof CampusApiError) || error.status !== 404) throw error;
  }
  if (!signal?.aborted && storedReceiptId(itemId) === claimId) saveReceiptId(itemId);
}

export function ClaimFlow({ item, onStatus }: { item: PublicItem; onStatus: (status: ItemStatus) => void }) {
  const [questions, setQuestions] = useState<string[]>([]);
  const [answers, setAnswers] = useState<string[]>([]);
  const [verification, setVerification] = useState<VerifyCheckResult>();
  const [claimant, setClaimant] = useState(item.isDemo ? "演示失主" : "");
  const [manual, setManual] = useState(false);
  const [evidence, setEvidence] = useState("");
  const [receipt, setReceipt] = useState<Claim>();
  const [loadingReceipt, setLoadingReceipt] = useState(true);
  const [receiptError, setReceiptError] = useState("");
  const [receiptNotice, setReceiptNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const requestInFlight = useRef(false);
  const [error, setError] = useState("");
  const firstAnswer = useRef<HTMLInputElement>(null);
  const claimantInput = useRef<HTMLInputElement>(null);
  const evidenceInput = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { if (questions.length && !manual && !busy) firstAnswer.current?.focus(); }, [questions, manual, busy]);
  useEffect(() => { if (verification?.passed && !busy) claimantInput.current?.focus(); }, [verification, busy]);
  useEffect(() => {
    if (!manual) return;
    if (claimantInput.current?.value.trim()) evidenceInput.current?.focus();
    else claimantInput.current?.focus();
  }, [manual]);

  useEffect(() => {
    const controller = new AbortController();
    const claimId = storedReceiptId(item.id);
    const request = claimId ? readReceipt(item.id, claimId, controller.signal) : Promise.resolve(undefined);
    request
      .then((result) => {
        if (controller.signal.aborted) return;
        setReceipt(result?.claim);
        if (result) onStatus(result.itemStatus);
        else if (claimId) setReceiptNotice("原申请记录已失效，可以重新申请。");
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setReceiptError(getErrorMessage(error));
      })
      .finally(() => { if (!controller.signal.aborted) setLoadingReceipt(false); });
    return () => controller.abort();
  }, [item.id, onStatus]);

  async function run(action: () => Promise<void>) {
    if (requestInFlight.current) return;
    requestInFlight.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (error) {
      setError(getErrorMessage(error));
    } finally {
      requestInFlight.current = false;
      setBusy(false);
    }
  }

  function begin() {
    void run(async () => {
      const result = await campusApi.questions(item.id);
      setAnswers(result.questions.map(() => ""));
      setQuestions(result.questions);
    });
  }

  function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      const result = await campusApi.verify(item.id, answers.map((answer) => answer.trim()));
      setVerification(result);
    });
  }

  function remember(claim: Claim) {
    saveReceiptId(item.id, claim.id);
    setReceipt(claim);
    setReceiptNotice("");
    if (claim.status === "pending") onStatus("verifying");
  }

  function openManual() {
    setError("");
    setManual(true);
    const publicDescription = [item.title, item.description, item.color, ...item.tags].join(" ");
    const extraDetails = answers.map((answer) => answer.trim()).filter((answer) => {
      return answer.length >= 6 && !publicDescription.includes(answer);
    }).join("；");
    setEvidence((current) => current || extraDetails);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!claimant.trim()) {
      setError("请填写申请人名称。");
      return;
    }
    const details = evidence.trim();
    const detailLength = details.normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, "").length;
    if (manual && detailLength < MIN_CLAIM_EVIDENCE_LENGTH) {
      setError(`请补充至少 ${MIN_CLAIM_EVIDENCE_LENGTH} 字的物品线索。`);
      evidenceInput.current?.focus();
      return;
    }
    void run(async () => {
      const base = { itemId: item.id, claimantName: claimant.trim() };
      const { claim, passed } = await campusApi.claim(manual
        ? { ...base, method: "manual", evidence: details }
        : { ...base, answers: answers.map((answer) => answer.trim()) });
      if (manual || passed) {
        remember(claim);
      } else {
        setVerification(undefined);
        setError("申请未通过，请重新核验物品特征，或申请人工复核。");
      }
    });
  }

  function refreshReceipt() {
    void run(async () => {
      const claimId = receipt?.id ?? storedReceiptId(item.id);
      try {
        const result = claimId ? await readReceipt(item.id, claimId) : undefined;
        setReceipt(result?.claim);
        setReceiptError("");
        if (result) onStatus(result.itemStatus);
        else setReceiptNotice("原申请记录已失效，可以重新申请。");
      } catch (error) {
        if (receipt) throw error;
        setReceiptError(getErrorMessage(error));
      }
    });
  }

  function startAgain() {
    saveReceiptId(item.id);
    setReceipt(undefined);
    setVerification(undefined);
    setManual(receipt?.method === "manual" || !item.canVerify);
    setError("");
  }

  const closed = item.status === "resolved";
  const manualReceipt = receipt?.method === "manual";
  const showManualLink = !manual && !verification?.passed && !receipt && !closed && !loadingReceipt && !receiptError;
  return (
    <section className="campus-panel claim-panel mt-4 space-y-4 p-5 sm:p-7" aria-labelledby="item-claim-heading">
      <h2 id="item-claim-heading" className="text-xl font-semibold">物品认领</h2>
      {receiptNotice && <p role="status" className="text-campus-muted">{receiptNotice}</p>}
      {loadingReceipt ? (
        <p role="status" className="text-campus-muted">正在查找认领申请…</p>
      ) : receiptError ? (
        <>
          <p role="alert" className="text-sm text-red-800">暂时无法读取认领进度。{receiptError}</p>
          <button type="button" className="campus-button campus-button--secondary" onClick={refreshReceipt} disabled={busy}>重试</button>
        </>
      ) : receipt ? (
        <>
          <div className="space-y-2 rounded-lg bg-campus-soft p-4 text-campus-deep" role="status">
            {receipt.status === "approved" && <p className="font-semibold">物品已完成交接。</p>}
            {receipt.status === "rejected" && <p className="font-semibold">这次申请未通过复核。</p>}
            {receipt.status === "pending" && (
              <p className="font-semibold">
                {manualReceipt ? "人工复核申请已提交，等待拾主或管理员处理。" : "认领申请已提交，等待拾主确认交接。"}
              </p>
            )}
            {manualReceipt && receipt.status === "pending" && (
              <p>请到校园服务台当面核对物品，现场确认后完成交接。</p>
            )}
            {!manualReceipt && receipt.status === "pending" && verification?.contactInfo && (
              <p className="wrap-break-word">{verification.contactInfo}</p>
            )}
          </div>
          {receipt.status === "pending" && (
            <button type="button" className="campus-button campus-button--secondary" onClick={refreshReceipt} disabled={busy}>
              {busy ? "正在刷新…" : "刷新认领进度"}
            </button>
          )}
          {receipt.status === "rejected" && !closed && (
            <button type="button" className="campus-button" onClick={startAgain}>重新提交申请</button>
          )}
        </>
      ) : closed ? (
        <p className="text-campus-muted">这件物品已找回。</p>
      ) : manual ? (
        <form method="post" onSubmit={submit} aria-label="提交人工复核申请" className="max-w-xl space-y-4">
          <label className="flex max-w-md flex-col gap-1.5 text-sm font-semibold">
            申请人名称
            <input name="claimantName" ref={claimantInput} className="campus-control" required maxLength={60} disabled={busy}
              value={claimant} onChange={(event) => setClaimant(event.target.value)} />
          </label>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="claim-evidence" className="text-sm font-semibold">补充说明</label>
            <p id="claim-evidence-help" className="text-sm text-campus-muted">
              用自己的话写出遗失地点、时间或独特外观，至少 {MIN_CLAIM_EVIDENCE_LENGTH} 字。内容仅限物品线索，请保护好证件号码和联系方式。
            </p>
            <textarea id="claim-evidence" name="evidence" ref={evidenceInput} className="campus-control"
              rows={4} required maxLength={evidenceMaxLength} aria-describedby="claim-evidence-help" disabled={busy}
              value={evidence} onChange={(event) => setEvidence(event.target.value)} />
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="submit" className="campus-button" disabled={busy}>
              {busy ? "提交中…" : "提交人工复核"}
            </button>
            <button type="button" className="campus-button campus-button--secondary" disabled={busy}
              onClick={() => { setManual(false); setError(""); }}>返回认领</button>
          </div>
        </form>
      ) : !item.canVerify ? (
        <p className="text-campus-muted">这件物品还没有核验题。你可以提交物品线索，请拾主人工复核。</p>
      ) : verification?.passed ? (
        <>
          <div role="status" className="space-y-1 rounded-lg bg-campus-soft p-4 text-campus-deep">
            <p>{verification.feedback}</p>
            {verification.contactInfo && <p className="wrap-break-word font-semibold">{verification.contactInfo}</p>}
          </div>
          <form method="post" onSubmit={submit} aria-label="提交认领申请" className="space-y-3">
            <label className="flex max-w-md flex-col gap-1.5 text-sm font-semibold">
              申请人名称
              <input name="claimantName" ref={claimantInput} className="campus-control" required maxLength={60} disabled={busy}
                value={claimant} onChange={(event) => setClaimant(event.target.value)} />
            </label>
            <button type="submit" className="campus-button" disabled={busy}>{busy ? "提交中…" : "提交认领申请"}</button>
          </form>
        </>
      ) : questions.length ? (
        <form method="post" onSubmit={verify} aria-label="回答核验问题" className="max-w-xl space-y-4">
          <p id="claim-answer-help" className="text-sm text-campus-muted">
            请用自己的话描述帖子里没有公开的细节，比如标记的位置或形状。记不清时可以申请人工复核。
          </p>
          {questions.map((question, index) => (
            <label key={`${index}-${question}`} className="flex flex-col gap-1.5 text-sm font-semibold">
              {question}
              <input name={`answer-${index + 1}`} ref={index === 0 ? firstAnswer : undefined}
                className="campus-control" maxLength={240} required value={answers[index] ?? ""} aria-describedby="claim-answer-help"
                aria-invalid={verification?.passed === false ? true : undefined} disabled={busy}
                onChange={(event) => {
                  const answer = event.target.value;
                  setAnswers((current) => current.map((value, n) => n === index ? answer : value));
                  setVerification(undefined);
                }} />
            </label>
          ))}
          {verification && (
            <p role="alert" className="text-sm text-red-800">
              {verification.feedback}
            </p>
          )}
          <button type="submit" className="campus-button" disabled={busy}>{busy ? "核验中…" : "核验答案"}</button>
        </form>
      ) : (
        <>
          <p className="text-campus-muted">回答拾主设置的核验问题，或补充物品线索申请人工复核。</p>
          <button type="button" className="campus-button" onClick={begin} disabled={busy}>
            {busy ? "正在生成核验题…" : "开始核验"}
          </button>
        </>
      )}
      {showManualLink && (
        <button type="button" className="campus-button campus-button--secondary" onClick={openManual} disabled={busy}>
          申请人工复核
        </button>
      )}
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
    </section>
  );
}

const claimStatusLabels: Record<Claim["status"], string> = {
  pending: "待确认", approved: "已交接", rejected: "已退回",
};

export function ClaimReview({ item, role, onChange }: {
  item: PublicItem;
  role: ClaimReviewerRole;
  onChange: (item: PublicItem) => void;
}) {
  const [claims, setClaims] = useState<ClaimForReview[]>();
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const reviewInFlight = useRef(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([campusApi.claims(item.id, role, controller.signal), campusApi.item(item.id, controller.signal)])
      .then(([{ claims }, { item }]) => {
        if (controller.signal.aborted) return;
        setClaims(claims);
        onChange(item);
      })
      .catch((error: unknown) => { if (!controller.signal.aborted) setError(getErrorMessage(error)); });
    return () => controller.abort();
  }, [item.id, role, onChange, attempt]);

  function refresh() {
    setClaims(undefined);
    setError("");
    setAttempt((current) => current + 1);
  }

  async function review(claimId: string, action: "confirm" | "reject") {
    if (reviewInFlight.current) return;
    reviewInFlight.current = true;
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const result = await campusApi.reviewClaim(claimId, action, role);
      onChange(result.item);
      setFeedback(action === "confirm" ? "已确认交接，物品状态更新为已找回。" : "已退回这条申请。");
      refresh();
    } catch (error) {
      setError(getErrorMessage(error));
    } finally {
      reviewInFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="campus-panel mt-4 space-y-4 p-5 sm:p-7" aria-labelledby="item-review-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="item-review-heading" className="text-xl font-semibold">认领申请</h2>
        <button type="button" className="campus-button campus-button--secondary" onClick={refresh}
          disabled={busy || (!claims && !error)}>刷新申请</button>
      </div>
      {feedback && <p role="status" className="font-medium text-campus-brand">{feedback}</p>}
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      {!claims && !error && <p role="status" className="text-campus-muted">正在加载申请…</p>}
      {claims && claims.length === 0 && <p className="text-campus-muted">这件物品还没有认领申请。</p>}
      {claims && claims.length > 0 && (
        <ul className="divide-y divide-campus-line" aria-label="申请列表">
          {claims.map((claim) => (
            <li key={claim.id} className="space-y-3 py-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="min-w-0">
                  <span className="font-medium wrap-break-word">{claim.claimantName}</span>
                  <time dateTime={claim.createdAt} className="ml-3 text-sm text-campus-muted">
                    {formatCampusDate(claim.createdAt)}
                  </time>
                </div>
                <span className="text-sm text-campus-muted">
                  {claim.method === "manual" && claim.status === "pending"
                    ? "待人工复核"
                    : claimStatusLabels[claim.status]}
                </span>
              </div>
              {claim.method === "manual" ? (
                <>
                  {claim.evidence && (
                    <div className="rounded-lg bg-campus-bg p-3 text-sm">
                      <p className="mb-1 font-semibold">申请人补充说明</p>
                      <p className="whitespace-pre-wrap wrap-break-word">{claim.evidence}</p>
                    </div>
                  )}
                  {claim.status === "pending" && <p className="text-sm text-campus-muted">请在校园服务台当面核对，交接后再确认。</p>}
                </>
              ) : claim.passed && (
                <p className="text-sm text-campus-brand">已通过自动核验</p>
              )}
              {claim.status === "pending" && item.status === "verifying" && (
                <div className="flex flex-wrap gap-3" role="group" aria-label={`${claim.claimantName}的认领申请`}>
                  <button type="button" className="campus-button" disabled={busy}
                    onClick={() => { void review(claim.id, "confirm"); }}>确认交接</button>
                  <button type="button" className="campus-button campus-button--secondary" disabled={busy}
                    onClick={() => { void review(claim.id, "reject"); }}>退回申请</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
