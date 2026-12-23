"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { campusApi, getErrorMessage } from "@/lib/api-client";
import { copyText } from "@/lib/clipboard";
import type { ItemStatus, PublicItem } from "@/types/api";
import type { ClaimInput, ClaimProgress } from "@/types/claim";
import { useSwitchDemoRole } from "./demo-shell";

export function ClaimFlow({ item, onStatus }: { item: PublicItem; onStatus: (status: ItemStatus) => void }) {
  const router = useRouter();
  const switchRole = useSwitchDemoRole();
  const [progress, setProgress] = useState<ClaimProgress>();
  const [text, setText] = useState("");
  const [contact, setContact] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [copyStatus, setCopyStatus] = useState("");
  const sending = useRef(false);
  const revision = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    const current = revision.current;
    campusApi.claimStatus(item.id, controller.signal).then(value => {
      if (controller.signal.aborted || current !== revision.current) return;
      setProgress(value);
      onStatus(value.itemStatus);
    }).catch(reason => {
      if (!controller.signal.aborted && current === revision.current) setError(getErrorMessage(reason));
    });
    return () => controller.abort();
  }, [item.id, onStatus, refresh]);

  async function send(input: ClaimInput) {
    if (sending.current) return;
    sending.current = true;
    revision.current++;
    setBusy(true);
    setError("");
    try {
      const value = await campusApi.claim(input);
      setProgress(value);
      setText("");
      setContact("");
      onStatus(value.itemStatus);
      window.dispatchEvent(new Event("campus:me-updated"));
    } catch (reason) {
      setError(getErrorMessage(reason));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  const phase = progress?.phase;
  const last = progress?.rounds?.at(-1);
  const canSubmit = phase === "ready" || progress?.needsContact;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (canSubmit) {
      void send({ action: "submit", itemId: item.id, evidence: text.trim() || "补充私密联系方式", contactInfo: contact.trim() });
    } else if (phase === "follow_up" && last) {
      void send({ action: "reply", itemId: item.id, roundId: last.id, reply: text.trim() });
    } else if (phase === "approved") {
      void send({ action: "note", itemId: item.id, note: text.trim() });
    }
  }

  return (
    <section className="campus-panel space-y-4 p-4 sm:p-6" aria-labelledby="item-claim-heading">
      <h2 id="item-claim-heading" className="text-base font-bold">归属核验</h2>
      {!progress && !error && <p role="status" className="text-sm text-campus-muted">正在读取认领进度…</p>}
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      {phase === "pending" && <p role="status" className="text-sm text-campus-muted">已提交，等待拾主复核。</p>}
      {phase === "rejected" && <p role="status" className="text-sm text-campus-muted">拾主未通过这条认领申请。</p>}
      {phase === "unavailable" && <p role="status" className="text-sm text-campus-muted">该物品目前无法发起认领。</p>}

      {Boolean(progress?.rounds?.length) && (
        <ol className="divide-y divide-campus-line border-y border-campus-line text-sm">
          {progress?.rounds?.map(round => (
            <li key={round.id} className="space-y-1 py-2 wrap-break-word">
              <p><strong>拾主：</strong>{round.question}</p>
              {round.reply && <p><strong>我的回复：</strong>{round.reply}</p>}
            </li>
          ))}
        </ol>
      )}
      {(canSubmit || phase === "follow_up") && (
        <form onSubmit={submit} className="space-y-3">
          {!progress?.needsContact && (
            <label className="grid gap-1.5 text-sm font-medium">
              {phase === "follow_up" ? "回复拾主" : "归属描述"}
              <textarea className="campus-control" required rows={3} maxLength={600} value={text}
                onChange={event => setText(event.target.value)} disabled={busy}
                placeholder="写下能证明归属的物品细节" />
            </label>
          )}
          {canSubmit && (
            <label className="grid gap-1.5 text-sm font-medium">
              私密联系方式
              <input className="campus-control" type="password" autoComplete="off" required maxLength={25}
                value={contact} onChange={event => setContact(event.target.value)} disabled={busy}
                placeholder="手机号或微信号" />
              <span className="text-xs font-normal text-campus-muted">拾主通过后才可查看。</span>
            </label>
          )}
          <button className="campus-button w-full sm:w-auto" disabled={busy} type="submit">
            {busy ? "提交中…" : progress?.needsContact ? "保存联系方式" : phase === "follow_up" ? "提交回复" : "提交认领"}
          </button>
        </form>
      )}
      {(phase === "approved" || phase === "resolved") && (
        <div className="space-y-3 border-y border-campus-line py-3">
          <p role="status" className="font-semibold">{phase === "approved" ? "拾主已通过认领" : "双方已确认交接完成"}</p>
          {progress?.contactInfo && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="wrap-break-word text-sm">拾主联系方式：{progress.contactInfo}</p>
              <button type="button" className="campus-button campus-button--secondary" onClick={async () => {
                setCopyStatus(await copyText(progress.contactInfo!) ? "已复制" : "请长按复制");
              }}>{copyStatus || "复制"}</button>
            </div>
          )}
          {progress?.note && <p className="text-sm wrap-break-word">交接留言：{progress.note}</p>}
          {phase === "approved" && !progress?.note && !progress?.needsContact && (
            <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
              <label className="grid min-w-0 flex-1 gap-1 text-sm">
                交接留言（选填）
                <input className="campus-control" required maxLength={200} value={text} onChange={event => setText(event.target.value)} disabled={busy} />
              </label>
              <button className="campus-button campus-button--secondary" disabled={busy || !text.trim()}>发送</button>
            </form>
          )}
          {progress?.handoffCode && !progress.finderConfirmed && (
            <p className="text-sm">当面向拾主出示交接码 <strong className="tracking-wider tabular-nums">{progress.handoffCode}</strong></p>
          )}
          {phase === "approved" && (
            <button type="button" className="campus-button" disabled={busy || !progress?.finderConfirmed}
              onClick={() => void send({ action: "received", itemId: item.id })}>
              {progress?.finderConfirmed ? "确认已交接" : "等待拾主核对交接码"}
            </button>
          )}
        </div>
      )}
      {(error || phase === "pending" || phase === "follow_up" || phase === "approved") && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="text-sm font-semibold text-campus-brand" disabled={busy}
            onClick={() => { setError(""); setRefresh(value => value + 1); }}>刷新进度</button>
          {(item.isDemo || phase === "pending" || phase === "approved") && (
            <button type="button" className="text-sm font-semibold text-campus-brand" onClick={() => {
              switchRole("finder");
              router.push("/me");
            }}>切换拾主视角</button>
          )}
        </div>
      )}
    </section>
  );
}
