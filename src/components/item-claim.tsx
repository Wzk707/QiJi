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
  const [lostPosts, setLostPosts] = useState<PublicItem[]>([]);
  const [lostItemId, setLostItemId] = useState("");
  const [contact, setContact] = useState("");
  const [newContact, setNewContact] = useState("");
  const [editingContact, setEditingContact] = useState(false);
  const [contactNotice, setContactNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [copyStatus, setCopyStatus] = useState("");
  const sending = useRef(false);
  const revision = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    const current = revision.current;
    void campusApi.me("loser", controller.signal).then(me => { if (!controller.signal.aborted) setLostPosts(me.posts.filter(p => p.type === "lost" && p.status === "open")); }).catch(() => {});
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
    setContactNotice("");
    try {
      const value = await campusApi.claim(input);
      setProgress(value);
      setText("");
      if (input.action === "contact") {
        setNewContact("");
        setEditingContact(false);
        setContactNotice("私密联系方式已更新。");
      } else {
        setContact("");
      }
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
  const canSubmit = phase === "ready" || (phase === "rejected" && ["open", "verifying"].includes(progress?.itemStatus ?? "")) || progress?.needsContact;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (canSubmit) {
      void send({ action: "submit", itemId: item.id, lostItemId: lostItemId || undefined, evidence: text.trim() || "补充私密联系方式", contactInfo: contact.trim() });
    } else if (phase === "follow_up" && last) {
      void send({ action: "reply", itemId: item.id, roundId: last.id, reply: text.trim() });
    } else if (phase === "approved") {
      void send({ action: "note", itemId: item.id, note: text.trim() });
    }
  }

  return (
    <section className="campus-panel space-y-4 p-4 sm:p-6" aria-labelledby="item-claim-heading">
      <h2 id="item-claim-heading" className="text-base font-bold">防冒领车核验</h2>
      {!progress && !error && <p role="status" className="text-sm text-campus-muted">正在读取认领进度…</p>}
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      {phase === "pending" && <p role="status" className="text-sm text-campus-muted">已提交，等待上报人复核。</p>}
      {phase === "rejected" && (
        <div role="status" className="space-y-1 rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2.5 text-sm text-amber-950">
          <p className="font-medium">
            上报人未通过这条认领申请{progress?.rejectionReason ? `：${progress.rejectionReason}` : "。"}
          </p>
          {["open", "verifying"].includes(progress?.itemStatus ?? "") && (
            <p className="text-xs text-amber-900/80">可补充更具体的未公开车辆特征后重新提交。</p>
          )}
        </div>
      )}
      {phase === "unavailable" && <p role="status" className="text-sm text-campus-muted">该车辆目前无法发起认领。</p>}

      {Boolean(progress?.rounds?.length) && (
        <ol className="divide-y divide-campus-line border-y border-campus-line text-sm">
          {progress?.rounds?.map(round => (
            <li key={round.id} className="space-y-1 py-2 wrap-break-word">
              <p><strong>上报人：</strong>{round.question}</p>
              {round.reply && <p><strong>我的回复：</strong>{round.reply}</p>}
            </li>
          ))}
        </ol>
      )}
      {(canSubmit || phase === "follow_up") && (
        <form onSubmit={submit} className="space-y-3">
          {!progress?.needsContact && (
            <label className="grid gap-1.5 text-sm font-medium">
              {phase === "follow_up" ? "回复上报人" : "车辆归属描述"}
              <textarea className="campus-control" required rows={3} maxLength={600} value={text}
                onChange={event => setText(event.target.value)} disabled={busy}
                placeholder={phase === "follow_up" ? "回复上报人的追问" : "请填写未公开特征，如车架号后四位、隐藏改装细节、贴纸位置或购车凭证特征，避免只写公开外观。"} />
            </label>
          )}
          {canSubmit && !progress?.needsContact && lostPosts.length > 0 && <label className="grid gap-1">关联我的寻车启事
            <select className="campus-control" value={lostItemId} onChange={e => setLostItemId(e.target.value)}>
              <option value="">不关联</option>{lostPosts.map(post => <option key={post.id} value={post.id}>{post.title}</option>)}
            </select></label>}
          {canSubmit && (
            <label className="grid gap-1.5 text-sm font-medium">
              私密联系方式
              <input className="campus-control" type="text" autoComplete="off" required maxLength={25}
                value={contact} onChange={event => setContact(event.target.value)} disabled={busy}
                placeholder="手机号或微信号" />
              <span className="text-xs font-normal text-campus-muted">上报人通过后才可查看。</span>
            </label>
          )}
          <button className="campus-button w-full sm:w-auto" disabled={busy} type="submit">
            {busy ? "提交中…" : progress?.needsContact ? "保存联系方式" : phase === "follow_up" ? "提交回复" : phase === "rejected" ? "重新提交认领" : "提交认领"}
          </button>
        </form>
      )}
      {(phase === "pending" || phase === "follow_up") && !progress?.needsContact && (
        <div className="space-y-2 border-t border-campus-line pt-3">
          {contactNotice && <p role="status" className="text-xs font-medium text-campus-brand">{contactNotice}</p>}
          {editingContact ? (
            <form className="flex flex-wrap items-center gap-2" onSubmit={event => {
              event.preventDefault();
              void send({ action: "contact", itemId: item.id, contactInfo: newContact.trim() });
            }}>
              <input aria-label="新的私密联系方式" className="campus-control min-w-0 flex-1" type="text" autoComplete="off"
                placeholder="新的手机号或微信号" value={newContact} required maxLength={25} disabled={busy}
                onChange={e => setNewContact(e.target.value)} />
              <button type="submit" className="campus-button min-h-9 px-3.5 text-xs" disabled={busy || !newContact.trim()}>
                {busy ? "更新中…" : "保存"}
              </button>
              <button type="button" className="campus-button campus-button--secondary min-h-9 px-3 text-xs" disabled={busy}
                onClick={() => { setEditingContact(false); setNewContact(""); setError(""); }}>
                取消
              </button>
            </form>
          ) : (
            <button type="button" className="text-xs font-semibold text-campus-brand hover:underline" disabled={busy}
              onClick={() => { setEditingContact(true); setContactNotice(""); setError(""); }}>
              修改私密联系方式
            </button>
          )}
        </div>
      )}
      {(phase === "approved" || phase === "resolved") && (
        <div className="space-y-3 border-y border-campus-line py-3">
          <p role="status" className="font-semibold">{phase === "approved" ? "上报人已通过认领" : "双方已确认交接完成"}</p>
          {progress?.contactInfo && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="wrap-break-word text-sm">上报人联系方式：{progress.contactInfo}</p>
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
            <p className="text-sm">当面向上报人出示交接码 <strong className="tracking-wider tabular-nums">{progress.handoffCode}</strong></p>
          )}
          {phase === "approved" && (
            <button type="button" className="campus-button" disabled={busy || !progress?.finderConfirmed}
              onClick={() => void send({ action: "received", itemId: item.id })}>
              {progress?.finderConfirmed ? "确认已交接" : "等待上报人核对交接码"}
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
            }}>切换上报人视角</button>
          )}
        </div>
      )}
    </section>
  );
}
