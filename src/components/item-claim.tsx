"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { campusApi, getErrorMessage } from "@/lib/api-client";
import type { ItemStatus, PublicItem } from "@/types/api";
import { MAX_CLAIM_FAILURES, type ClaimInput, type ClaimProgress } from "@/types/claim";
import { useSwitchDemoRole } from "./demo-shell";

const statusText: Partial<Record<ClaimProgress["phase"], string>> = {
  pending: "已把你的描述交给拾主复核，请稍后到「我的」查看审核结果。",
  rejected: "这条认领申请未通过拾主复核。",
  resolved: "双方均已确认交接，物品已顺利找回。",
  unavailable: "这件物品已有认领结果，暂不可再申请。",
};

const claimSteps = ["发起核验", "答题 / 复核", "解锁联系", "双方交接"] as const;

function currentClaimStep(phase?: ClaimProgress["phase"], manualOpen?: boolean): number {
  if (!phase || phase === "ready") return manualOpen ? 1 : 0;
  if (phase === "answering" || phase === "manual" || phase === "pending" || phase === "rejected") return 1;
  if (phase === "approved") return 2;
  if (phase === "resolved") return 4;
  return 0;
}

const demoOwnerMemories: Record<string, { place: string; time: string; detail: string }> = {
  "demo-found-umbrella": { place: "靠近西侧书架第3排", time: "昨晚闭馆前约9点半", detail: "伞内有红色五角星贴纸" },
  "demo-found-earbuds": { place: "二楼靠窗第三张餐桌", time: "午饭高峰后1点左右", detail: "充电盒底部有蓝色圆点" },
  "demo-found-card": { place: "204教室门口饮水机旁", time: "上午第二节下课后", detail: "卡套夹层里有猫咪贴纸" },
  "demo-found-bottle": { place: "主席台西侧看台台阶", time: "傍晚体测结束后", detail: "杯套里面缝了白色小花" },
  "demo-found-notebook": { place: "三楼东区第6排插座旁", time: "下午4点半自习换座时", detail: "封底内侧印着一只小鲸鱼" },
  "demo-found-cap": { place: "篮球场南侧第三排长凳", time: "傍晚打完球后6点左右", detail: "帽檐内侧有黄色月亮刺绣" },
  "demo-found-keys": { place: "菜鸟驿站3号货架下方", time: "中午取完快递12点半", detail: "钥匙圈上挂着紫色小恐龙" },
  "demo-found-drive": { place: "302机房前排第2台主机旁", time: "实验课下课前", detail: "金属壳内侧有白色字母K" },
  "demo-found-glasses": { place: "服务台西侧宣传栏下长椅", time: "上午10点办事大厅外", detail: "左侧镜腿内侧有橙色横线" },
};

export function ClaimFlow({ item, onStatus }: { item: PublicItem; onStatus: (status: ItemStatus) => void }) {
  const router = useRouter();
  const switchRole = useSwitchDemoRole();
  const [progress, setProgress] = useState<ClaimProgress>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const [customChoiceKey, setCustomChoiceKey] = useState("");
  const [manualOpen, setManualOpen] = useState(false);
  const [showDemoMemory, setShowDemoMemory] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const [refresh, setRefresh] = useState(0);
  const sending = useRef(false);
  const answerInput = useRef<HTMLInputElement>(null);
  const questionCard = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    campusApi.claimStatus(item.id, controller.signal).then(value => {
      if (!controller.signal.aborted) { setProgress(value); onStatus(value.itemStatus); }
    }).catch(error => { if (!controller.signal.aborted) setError(getErrorMessage(error)); });
    return () => controller.abort();
  }, [item.id, onStatus, refresh]);

  const current = progress?.phase;
  const question = progress?.question;
  const questionKey = question ? `${question.round}:${question.number}` : "";
  const isChoice = Boolean(question?.options?.length);
  const usingCustomInput = isChoice && customChoiceKey === questionKey;
  const selectedOptionIndex = isChoice && !usingCustomInput && question?.options
    ? question.options.findIndex(opt => opt === text)
    : -1;
  const selectedLetter = selectedOptionIndex >= 0 ? String.fromCharCode(65 + selectedOptionIndex) : "";

  const trimmedOpen = !isChoice || usingCustomInput ? text.trim() : "";
  const looksLikePublicOnly = Boolean(
    trimmedOpen
    && trimmedOpen.length >= 2
    && [item.title, item.color, item.location, item.category, ...item.tags]
      .some((pub) => pub && pub.replace(/\s+/g, "").toLowerCase().includes(trimmedOpen.replace(/\s+/g, "").toLowerCase())),
  );
  useEffect(() => {
    if (!question || busy) return;
    if (!isChoice && window.matchMedia?.("(pointer: fine)").matches) {
      answerInput.current?.focus();
    } else {
      questionCard.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [question, busy, isChoice]);

  async function send(command: ClaimInput) {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      const value = await campusApi.claim(command);
      setProgress(value);
      setText("");
      setCustomChoiceKey("");
      setManualOpen(false);
      onStatus(value.itemStatus);
    } catch (error) {
      setError(getErrorMessage(error));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!text.trim()) return;
    if (question) {
      void send({ action: "answer", itemId: item.id, number: question.number, round: question.round, answer: text.trim() });
    } else if (current === "approved") {
      void send({ action: "note", itemId: item.id, note: text.trim() });
    } else {
      void send({ action: "manual", itemId: item.id, evidence: text.trim() });
    }
  }

  async function copyContact(value: string) {
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        ok = true;
      }
    } catch { /* Fall through to legacy selection copy for HTTP origins. */ }
    if (!ok) {
      try {
        const area = document.createElement("textarea");
        area.value = value;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        ok = document.execCommand("copy");
        document.body.removeChild(area);
      } catch { ok = false; }
    }
    setCopyState(ok ? "copied" : "failed");
    window.setTimeout(() => setCopyState("idle"), 2500);
  }

  const canSwitchManual = current === "ready" && (!item.canVerify || (progress?.failures ?? 0) >= 1);
  const showManualForm = current === "manual" || (canSwitchManual && manualOpen);
  const canStartAuto = current === "ready" && !showManualForm;
  const waitingFinder = current === "pending" || (current === "approved" && Boolean(progress?.claimantConfirmed) && !progress?.finderConfirmed);
  const activeStep = currentClaimStep(current, showManualForm);
  const unlocked = current === "approved" || current === "resolved";

  function goAsFinder() {
    switchRole("finder");
    router.push("/me");
  }

  return (
    <section className="campus-panel claim-panel claim-panel--ai mt-5 space-y-4 p-5 sm:p-7" aria-labelledby="item-claim-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 id="item-claim-heading" className="text-xl font-bold">认领与防冒领验证</h2>
          <span className="ai-chip">✦ {item.canVerify ? "AI 自动出题核验" : "拾主人工复核"}</span>
        </div>
        {progress && (current === "ready" || current === "answering") && item.canVerify && (
          <span className="text-xs font-semibold text-campus-ai">
            剩余验证机会 {progress.remaining ?? MAX_CLAIM_FAILURES} / {MAX_CLAIM_FAILURES}
          </span>
        )}
      </div>

      {progress && current !== "unavailable" && (
        <ol className="claim-stepper" aria-label="认领流程步骤">
          {claimSteps.map((label, idx) => {
            const state = idx < activeStep ? "done" : idx === activeStep ? "current" : "todo";
            return (
              <li key={label} data-state={state} aria-current={state === "current" ? "step" : undefined}>
                <span className="claim-step-dot" aria-hidden="true">{state === "done" ? "✓" : idx + 1}</span>
                <span>{label}</span>
              </li>
            );
          })}
        </ol>
      )}

      {progress && !unlocked && current !== "unavailable" && (
        <div className="space-y-2">
          <p className="flex items-center gap-1.5 rounded-xl bg-campus-bg/85 px-3 py-2 text-xs text-campus-muted">
            <span aria-hidden="true">🔒</span>
            <span>拾主私密联系方式已隐藏，仅在你通过核验或人工复核后自动解锁。</span>
          </p>
          {item.isDemo && demoOwnerMemories[item.id] && (
            <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">
                  演示体验提示：本条为模拟物品，真实用户并不知道其设定细节
                </span>
                <button
                  type="button"
                  className="font-bold text-campus-brand hover:underline"
                  aria-expanded={showDemoMemory}
                  onClick={() => setShowDemoMemory((open) => !open)}
                >
                  {showDemoMemory ? "收起模拟失主记忆 ▴" : "代入模拟失主（查看记忆卡片）▾"}
                </button>
              </div>
              {showDemoMemory && (
                <div className="mt-2 space-y-1 border-t border-amber-200/70 pt-2 leading-relaxed">
                  <p>
                    假设你是这件物品的失主：你印象中大概是 <strong>{demoOwnerMemories[item.id].time}</strong>，
                    落在 <strong>{demoOwnerMemories[item.id].place}</strong>，物品上有一处专属细节：
                    <strong>{demoOwnerMemories[item.id].detail}</strong>。
                  </p>
                  <p className="text-[11px] text-amber-900/80">
                    说明：真实拾主发布的物品绝不显示此卡片；此处仅便于答辩评委与体验者分别测试「答对通过」与「答错拦截」。
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {!progress && !error && <p role="status" className="text-sm text-campus-muted">正在读取认领进度…</p>}
      {error && <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-800">{error}</p>}

      {progress && progress.score !== undefined && current === "ready" && (
        <div role="status" className="rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-sm text-amber-950 space-y-1">
          <p>
            上轮答对 <strong>{progress.score}</strong> 题（需至少答对 2 题通过），还可换题重试 <strong>{progress.remaining}</strong> 次。
          </p>
          <p className="text-xs text-amber-900/85">
            别担心：你可以点「换题重新验证」换一组更顺手的题目，或直接点「转人工复核」把你记得的细节发给拾主核对。
          </p>
        </div>
      )}

      {canStartAuto && (
        <div className="space-y-3">
          <p className="text-xs text-campus-muted">
            {item.canVerify
              ? "AI 将结合隐藏线索为你定制 3 道核验题（含快捷选择题与细节题），答对至少 2 题即可自动解锁联系方式；记不清也可转拾主人工复核。"
              : "拾主未填写足够自动出题线索，提交归属细节后将由拾主人工复核。"}
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <button type="button" className="campus-button ai-button" disabled={busy}
              onClick={() => void send({ action: "start", itemId: item.id })}>
              <span aria-hidden="true" className="mr-1.5">✦</span>
              {busy ? "AI 正在结合隐藏线索出题…" : progress?.failures ? "换题重新验证" : item.canVerify ? "开始 AI 认领核验" : "问答提交人工复核"}
            </button>
            {canSwitchManual && (
              <button type="button" className="campus-button campus-button--secondary" disabled={busy}
                onClick={() => { setManualOpen(true); setText(""); }}>
                {item.canVerify ? "转人工复核" : "直接填写归属说明"}
              </button>
            )}
          </div>
        </div>
      )}

      {question && (
        <form onSubmit={submit} className="max-w-2xl space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold text-campus-ai">
              <span>第 {question.number} / {question.total} 题</span>
              <span>{Math.round((question.number / question.total) * 100)}%</span>
            </div>
            <div className="claim-progress" aria-hidden="true">
              <i style={{ width: `${(question.number / question.total) * 100}%` }} />
            </div>
          </div>
          <div ref={questionCard} className="rounded-2xl border border-[#d9cfea] bg-campus-ai-soft/65 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-campus-ink">{question.text}</p>
              <span className="shrink-0 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-campus-ai border border-[#dcd1f6]">
                {isChoice ? "单选题" : "细节简答"}
              </span>
            </div>
            {isChoice && !usingCustomInput && question.options ? (
              <div className="space-y-2.5">
                <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label={question.text}>
                  {question.options.map((option, idx) => {
                    const letter = String.fromCharCode(65 + idx);
                    const selected = text === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        disabled={busy}
                        className="claim-option-card"
                        data-selected={selected}
                        onClick={() => setText(option)}
                      >
                        <span className="claim-option-badge" aria-hidden="true">{letter}</span>
                        <span className="min-w-0 flex-1 text-left wrap-break-word">{option}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center justify-between gap-2 pt-0.5 text-xs">
                  <span className="text-campus-muted">点击最符合印象的一项即可</span>
                  <button
                    type="button"
                    className="font-semibold text-campus-ai hover:underline"
                    disabled={busy}
                    onClick={() => {
                      setText("");
                      setCustomChoiceKey(questionKey);
                    }}
                  >
                    以上都不符？自己填写 →
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <label className="grid gap-1.5 text-xs text-campus-muted">
                  <span>用自己的话描述即可，无需与拾主原文一字不差</span>
                  <input ref={answerInput} className="campus-control bg-white text-sm font-normal text-campus-ink" name="answer" maxLength={240} required
                    disabled={busy} value={text} onChange={event => setText(event.target.value)}
                    onKeyDown={event => {
                      if (event.key === "Enter" && (event.nativeEvent.isComposing || event.keyCode === 229)) {
                        event.preventDefault();
                      }
                    }}
                    placeholder="写下你记得的具体细节…" />
                </label>
                {looksLikePublicOnly && (
                  <p role="status" className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
                    提示：你输入的内容已在物品公开信息中显示，请补充只有失主知道的隐蔽细节（如贴纸、位置或痕迹）。
                  </p>
                )}
                {isChoice && (
                  <button
                    type="button"
                    className="text-xs font-semibold text-campus-ai hover:underline"
                    disabled={busy}
                    onClick={() => {
                      setText("");
                      setCustomChoiceKey("");
                    }}
                  >
                    ← 返回选项选择
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" className="campus-button ai-button" disabled={busy || !text.trim()}>
              {busy
                ? "AI 评分中…"
                : question.number === question.total
                  ? (selectedLetter ? `确认选择 ${selectedLetter}，提交评分` : "提交验证并评分")
                  : (selectedLetter ? `确认选择 ${selectedLetter}，进入下一题 →` : "提交并进入下一题 →")}
            </button>
          </div>
        </form>
      )}

      {showManualForm && (
        <form onSubmit={submit} className="max-w-2xl space-y-3">
          <label className="grid gap-1.5 text-sm font-semibold">
            补充归属线索
            <textarea className="campus-control" required maxLength={600} rows={3} disabled={busy} value={text}
              onChange={event => setText(event.target.value)}
              placeholder="写下能证明归属的细节，提交后由拾主复核" />
          </label>
          <div className="flex flex-wrap gap-2.5">
            <button type="submit" className="campus-button" disabled={busy || !text.trim()}>
              {busy ? "提交中…" : "提交拾主人工复核"}
            </button>
            {manualOpen && (
              <button type="button" className="campus-button campus-button--secondary" disabled={busy}
                onClick={() => { setManualOpen(false); setText(""); }}>
                返回 AI 换题重试
              </button>
            )}
          </div>
        </form>
      )}

      {current === "pending" && progress?.failures === MAX_CLAIM_FAILURES && (
        <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          已连续三次未通过自动验证，当前物品已为你转入拾主人工复核通道，并已同步通知管理员。
        </p>
      )}
      {current && statusText[current] && (
        <p role="status" className="rounded-xl bg-campus-bg px-4 py-3 text-sm text-campus-muted">{statusText[current]}</p>
      )}

      {(current === "approved" || current === "resolved") && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-emerald-200 bg-campus-soft/75 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p role="status" className="font-bold text-campus-deep">
                ✓ {current === "approved" ? "认领验证已通过，联系方式已解锁" : "双方已确认交接完成"}
              </p>
              {progress?.score !== undefined && (
                <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-campus-brand">
                  核验答对 {progress.score} 题
                </span>
              )}
            </div>
            {progress?.contactInfo ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-3 border border-campus-line">
                <div className="min-w-0">
                  <p className="text-xs text-campus-muted">拾主私密联系方式</p>
                  <p className="mt-0.5 font-semibold wrap-break-word text-campus-ink">{progress.contactInfo}</p>
                </div>
                <button type="button" className="campus-button campus-button--secondary shrink-0"
                  onClick={() => void copyContact(progress.contactInfo!)}>
                  {copyState === "copied" ? "已复制 ✓" : copyState === "failed" ? "复制失败，请长按复制" : "复制联系方式"}
                </button>
              </div>
            ) : (
              <p className="text-sm text-campus-muted">请前往校园服务中心办理交接。</p>
            )}
          </div>

          {progress?.note && (
            <div className="rounded-xl bg-campus-bg px-4 py-3 text-sm">
              <span className="font-semibold text-campus-muted">交接留言：</span>
              <span className="wrap-break-word">{progress.note}</span>
            </div>
          )}

          {current === "approved" && !progress?.note && (
            <form className="max-w-xl space-y-2" onSubmit={submit}>
              <label className="grid gap-1.5 text-sm font-semibold">
                交接留言
                <input className="campus-control" required maxLength={200} disabled={busy} value={text}
                  onChange={event => setText(event.target.value)} placeholder="如：下午五点图书馆一楼见" />
              </label>
              <button type="submit" className="campus-button campus-button--secondary" disabled={busy || !text.trim()}>
                {busy ? "发送中…" : "发送交接留言"}
              </button>
            </form>
          )}

          {current === "approved" && (
            <div className="space-y-3 border-t border-campus-line pt-4">
              <p className="text-xs font-semibold text-campus-deep">
                {progress?.claimantConfirmed
                  ? "下一步：你已确认收到物品，等待拾主在「我的」点击确认交接后即完成结案。"
                  : "下一步：请联系拾主约定见面地点（也可留一条交接留言），拿到物品后点击「确认已收到物品」。"}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2 text-xs">
                  <span className={`handoff-pill ${progress?.claimantConfirmed ? "handoff-pill--done" : ""}`}>
                    {progress?.claimantConfirmed ? "✓ 失主已确认收到" : "○ 等待你确认收到"}
                  </span>
                  <span className={`handoff-pill ${progress?.finderConfirmed ? "handoff-pill--done" : ""}`}>
                    {progress?.finderConfirmed ? "✓ 拾主已确认交接" : "○ 等待拾主确认"}
                  </span>
                </div>
                {!progress?.claimantConfirmed && (
                  <button type="button" className="campus-button" disabled={busy}
                    onClick={() => void send({ action: "received", itemId: item.id })}>
                    {busy ? "确认中…" : "确认已收到物品"}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {(current === "approved" || current === "pending" || error) && (
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button type="button" className="campus-button campus-button--secondary" disabled={busy}
            onClick={() => { setError(""); setRefresh(value => value + 1); }}>刷新认领进度</button>
          {waitingFinder && (
            <button type="button" className="campus-button campus-button--secondary text-campus-ai border-[#d9cdf5]"
              onClick={goAsFinder}>
              {current === "pending" ? "切换至「拾主」前往审核 →" : "切换至「拾主」确认交接 →"}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
