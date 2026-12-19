"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { campusApi, getErrorMessage } from "@/lib/api-client";
import type { Claim, ItemStatus, PublicItem, VerifyCheckResult } from "@/types/api";
import { formatCampusDate } from "./item-card";

export function ClaimFlow({ item, onStatus }: { item: PublicItem; onStatus: (status: ItemStatus) => void }) {
  const [questions, setQuestions] = useState<string[]>([]);
  const [answers, setAnswers] = useState<string[]>([]);
  const [verification, setVerification] = useState<VerifyCheckResult>();
  const [claimant, setClaimant] = useState(item.isDemo ? "演示失主" : "");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const firstAnswer = useRef<HTMLInputElement>(null);
  const claimantInput = useRef<HTMLInputElement>(null);

  useEffect(() => { if (questions.length) firstAnswer.current?.focus(); }, [questions]);
  useEffect(() => { if (verification?.passed) claimantInput.current?.focus(); }, [verification]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (error) {
      setError(getErrorMessage(error));
    } finally {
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
      if (result.itemStatus) onStatus(result.itemStatus);
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      const result = await campusApi.claim({
        itemId: item.id, claimantName: claimant.trim(), answers: answers.map((answer) => answer.trim()),
      });
      if (result.passed) setSubmitted(true);
      else setError("申请未通过，请重新核验物品特征。");
    });
  }

  const closed = item.status === "resolved";
  return (
    <section className="campus-panel mt-5 space-y-4 p-5 sm:p-7" aria-labelledby="item-claim-heading">
      <h2 id="item-claim-heading" className="text-xl font-semibold">物品认领</h2>
      {closed ? (
        <p className="text-campus-muted">这件物品已找回。</p>
      ) : !item.canVerify ? (
        <p className="text-campus-muted">拾主还未添加核验线索，暂时无法申请认领。</p>
      ) : submitted ? (
        <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 font-medium text-campus-brand">
          认领申请已提交，等待拾主确认交接。
        </p>
      ) : verification?.passed ? (
        <>
          <div role="status" className="space-y-1 rounded-lg bg-emerald-50 p-4 text-campus-brand">
            <p>{verification.feedback}</p>
            {verification.contactInfo && <p className="wrap-break-word font-semibold">{verification.contactInfo}</p>}
          </div>
          <form method="post" onSubmit={submit} aria-label="提交认领申请" className="space-y-3">
            <label className="flex max-w-md flex-col gap-1.5 text-sm font-semibold">
              申请人名称
              <input name="claimantName" ref={claimantInput} className="campus-control" required maxLength={60}
                value={claimant} onChange={(event) => setClaimant(event.target.value)} />
            </label>
            <button type="submit" className="campus-button" disabled={busy}>{busy ? "提交中…" : "提交认领申请"}</button>
          </form>
        </>
      ) : questions.length ? (
        <form method="post" onSubmit={verify} aria-label="回答核验问题" className="max-w-xl space-y-4">
          <span className="sr-only" aria-live="polite">{busy ? "正在核验答案" : ""}</span>
          {questions.map((question, index) => (
            <label key={`${index}-${question}`} className="flex flex-col gap-1.5 text-sm font-semibold">
              {question}
              <input name={`answer-${index + 1}`} ref={index === 0 ? firstAnswer : undefined}
                className="campus-control" maxLength={240} required value={answers[index] ?? ""}
                onChange={(event) => {
                  const answer = event.target.value;
                  setAnswers((current) => current.map((value, n) => n === index ? answer : value));
                }} />
            </label>
          ))}
          {verification && <p role="alert" className="text-sm text-red-800">{verification.feedback}</p>}
          <button type="submit" className="campus-button" disabled={busy}>{busy ? "核验中…" : "核验答案"}</button>
        </form>
      ) : (
        <>
          <p className="text-campus-muted">回答拾主设置的核验问题，再提交认领申请。</p>
          <button type="button" className="campus-button" onClick={begin} disabled={busy}>
            {busy ? "正在生成核验题…" : "开始核验"}
          </button>
        </>
      )}
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
    </section>
  );
}

const claimStatusLabels: Record<Claim["status"], string> = {
  pending: "待确认", approved: "已交接", rejected: "未通过",
};

export function ClaimReview({ item, onChange }: { item: PublicItem; onChange: (item: PublicItem) => void }) {
  const [claims, setClaims] = useState<Claim[]>();
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    campusApi.claims(item.id, controller.signal)
      .then(({ claims }) => { if (!controller.signal.aborted) setClaims(claims); })
      .catch((error: unknown) => { if (!controller.signal.aborted) setError(getErrorMessage(error)); });
    return () => controller.abort();
  }, [item.id, attempt]);

  function refresh() {
    setClaims(undefined);
    setError("");
    setAttempt((current) => current + 1);
  }

  async function review(status: "resolved" | "open") {
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const result = await campusApi.updateStatus(item.id, status);
      onChange(result.item);
      setFeedback(status === "resolved" ? "已确认交接，物品状态更新为已找回。" : "已退回申请，物品重新开放认领。");
      refresh();
    } catch (error) {
      setError(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const pending = claims?.find((claim) => claim.status === "pending");
  return (
    <section className="campus-panel mt-5 space-y-4 p-5 sm:p-7" aria-labelledby="item-review-heading">
      <h2 id="item-review-heading" className="text-xl font-semibold">认领申请</h2>
      {feedback && <p role="status" className="font-medium text-campus-brand">{feedback}</p>}
      {error && (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-red-800">{error}</p>
          <button type="button" className="campus-button campus-button--secondary" onClick={refresh}>刷新申请</button>
        </div>
      )}
      {!claims && !error && <p role="status" className="text-campus-muted">正在加载申请…</p>}
      {claims && claims.length === 0 && <p className="text-campus-muted">这件物品还没有认领申请。</p>}
      {claims && claims.length > 0 && (
        <ul className="divide-y divide-campus-line" aria-label="申请列表">
          {claims.map((claim) => (
            <li key={claim.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
              <div className="min-w-0">
                <span className="font-medium wrap-break-word">{claim.claimantName}</span>
                <time dateTime={claim.createdAt} className="ml-3 text-sm text-campus-muted">
                  {formatCampusDate(claim.createdAt)}
                </time>
              </div>
              <span className="text-sm text-campus-muted">{claimStatusLabels[claim.status]}</span>
            </li>
          ))}
        </ul>
      )}
      {pending && item.status === "verifying" && (
        <div className="flex flex-wrap gap-3">
          <button type="button" className="campus-button" disabled={busy} onClick={() => { void review("resolved"); }}>
            确认交接
          </button>
          <button type="button" className="campus-button campus-button--secondary" disabled={busy}
            onClick={() => { void review("open"); }}>退回申请</button>
        </div>
      )}
    </section>
  );
}
