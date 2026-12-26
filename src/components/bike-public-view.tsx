"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { campusApi, getErrorMessage } from "@/lib/api-client";
import type { PublicBikeProfile } from "@/types/bike";

const quickNotes = [
  "同学你好，你的车稍微挡到通道了，麻烦方便时挪一下～",
  "同学你好，你的车灯忘记关了，提醒一下！",
  "同学你好，你的车头盔/雨衣掉在地上了，帮你放车篮里啦。",
];

export function BikePublicView({ bike }: { bike: PublicBikeProfile }) {
  const [content, setContent] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !content.trim()) return;
    setBusy(true);
    setError("");
    try {
      await campusApi.sendBikeMessage(bike.id, content.trim());
      setContent("");
      setSent(true);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main id="campus-content" tabIndex={-1} className="campus-width py-5 pb-12 sm:py-8">
      <div className="mx-auto max-w-lg space-y-4">
        <Link href="/bikes" className="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-campus-brand hover:underline">
          ‹ 返回停放与车辆档案
        </Link>

        <section className="campus-panel space-y-4 p-5 sm:p-6" aria-labelledby="bike-public-title">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="type-pill" data-type="found">{bike.vehicleType}</span>
              <h1 id="bike-public-title" className="mt-2 text-xl font-bold text-campus-ink">
                {bike.color} · {bike.brand}
              </h1>
              {bike.parkingZoneLabel && (
                <p className="mt-1 text-xs text-campus-muted">常停区域：{bike.parkingZoneLabel}</p>
              )}
            </div>
          </div>

          {bike.imageUrl && (
            <Image unoptimized src={bike.imageUrl} alt={bike.brand} width={560} height={380} className="aspect-[4/3] w-full rounded-xl border border-campus-line object-cover" />
          )}

          <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-campus-muted">
            为保护车主隐私，扫码页仅显示车辆品牌与颜色，不公开车主手机号、微信号及车架号。
          </p>
        </section>

        <section className="campus-panel space-y-3.5 p-5 sm:p-6" aria-labelledby="bike-msg-heading">
          <h2 id="bike-msg-heading" className="text-base font-bold text-campus-ink">给车主留言</h2>
          {sent && (
            <p role="status" className="rounded-lg border border-sky-200 bg-campus-soft px-3 py-2 text-xs font-medium text-campus-brand">
              留言已送达车主站内通知，感谢你的热心提醒！
            </p>
          )}
          {error && <p role="alert" className="text-xs text-red-800">{error}</p>}

          <div className="flex flex-wrap gap-1.5">
            {quickNotes.map((note) => (
              <button
                key={note}
                type="button"
                className="clean-pill min-h-8 text-left text-xs"
                onClick={() => { setContent(note); setSent(false); }}
              >
                {note.slice(5, 22)}…
              </button>
            ))}
          </div>

          <form onSubmit={(e) => { void submit(e); }} className="space-y-3">
            <label className="grid gap-1.5 text-xs font-semibold text-campus-muted">
              留言内容
              <textarea
                className="campus-control font-normal"
                rows={3}
                required
                minLength={2}
                maxLength={200}
                value={content}
                onChange={(e) => { setContent(e.target.value); setSent(false); }}
                placeholder="如：同学你好，你的车停在消防通道边，麻烦挪一下"
                disabled={busy}
              />
            </label>
            <button type="submit" className="campus-button w-full text-xs" disabled={busy || !content.trim()}>
              {busy ? "发送中…" : "发送留言给车主"}
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}
