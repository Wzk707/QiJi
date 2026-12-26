"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { campusApi, getErrorMessage } from "@/lib/api-client";
import type { PublicBikeProfile } from "@/types/bike";

const movePresets = [
  { label: "堵通道请挪车", text: "你的车辆停在通道口影响通行，麻烦尽快挪入停车线内。", kind: "move_request" as const },
  { label: "占消防通道", text: "你的车辆位于消防通道附近，请立即挪至规范停放区。", kind: "move_request" as const },
  { label: "停放未入线", text: "车辆停放超出白线区域，方便时请帮忙摆正归位。", kind: "move_request" as const },
  { label: "车灯/物品提醒", text: "同学你好，你的车尾灯没关或车篮有物品掉落，提醒一下。", kind: "reminder" as const },
];

export function BikePublicView({ bike }: { bike: PublicBikeProfile }) {
  const [content, setContent] = useState("");
  const [kind, setKind] = useState<"move_request" | "reminder">("move_request");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !content.trim()) return;
    setBusy(true);
    setError("");
    try {
      await campusApi.sendBikeMessage(bike.id, content.trim(), kind);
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
        <Link href="/archive" className="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-campus-brand hover:underline">
          ‹ 返回车辆档案
        </Link>

        <section className="campus-panel space-y-3.5 p-5 sm:p-6" aria-labelledby="bike-public-title">
          <div>
            <span className="type-pill" data-type="found">{bike.vehicleType}</span>
            <h1 id="bike-public-title" className="mt-2 text-xl font-bold text-campus-ink">
              {bike.color} · {bike.brand}
            </h1>
            {bike.parkingZoneLabel && (
              <p className="mt-1 text-xs text-campus-muted">常停区域：{bike.parkingZoneLabel}</p>
            )}
          </div>

          {bike.imageUrl && (
            <Image unoptimized src={bike.imageUrl} alt={bike.brand} width={560} height={380} className="aspect-[4/3] w-full rounded-xl border border-campus-line object-cover" />
          )}

          <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-campus-muted">
            隐私保护：扫码仅展示车辆基础外观，不公开车主联系方式及车架号。
          </p>
        </section>

        <section className="campus-panel space-y-3.5 p-5 sm:p-6" aria-labelledby="bike-msg-heading">
          <div className="flex items-center justify-between gap-2">
            <h2 id="bike-msg-heading" className="text-base font-bold text-campus-ink">通知车主挪车 / 留言</h2>
            <span className="rounded bg-campus-soft px-2 py-0.5 text-[11px] font-semibold text-campus-brand">
              {kind === "move_request" ? "挪车提醒" : "普通留言"}
            </span>
          </div>

          {sent && (
            <p role="status" className="rounded-lg border border-sky-200 bg-campus-soft px-3 py-2 text-xs font-medium text-campus-brand">
              已发送至车主站内待办，车主挪车后可一键确认。
            </p>
          )}
          {error && <p role="alert" className="text-xs text-red-800">{error}</p>}

          <div className="flex flex-wrap gap-1.5">
            {movePresets.map((preset) => (
              <button
                key={preset.label}
                type="button"
                className="clean-pill min-h-8 text-xs"
                onClick={() => {
                  setKind(preset.kind);
                  setContent(preset.text);
                  setSent(false);
                }}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <form onSubmit={(e) => { void submit(e); }} className="space-y-3">
            <textarea
              aria-label="提醒内容"
              className="campus-control font-normal"
              rows={3}
              required
              minLength={2}
              maxLength={200}
              value={content}
              onChange={(e) => { setContent(e.target.value); setSent(false); }}
              placeholder="输入挪车位置或提醒内容…"
              disabled={busy}
            />
            <button type="submit" className="campus-button w-full text-xs" disabled={busy || !content.trim()}>
              {busy ? "发送中…" : kind === "move_request" ? "立即通知车主挪车" : "发送留言"}
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}
