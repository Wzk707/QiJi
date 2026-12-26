"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";
import Link from "next/link";

export function BikeQrCode({ bikeId, label }: { bikeId: string; label: string }) {
  const [dataUrl, setDataUrl] = useState("");
  const path = `/bikes/${encodeURIComponent(bikeId)}`;

  useEffect(() => {
    const url = typeof window !== "undefined" ? `${window.location.origin}${path}` : path;
    let active = true;
    void QRCode.toDataURL(url, {
      width: 180,
      margin: 1,
      color: { dark: "#0e223d", light: "#ffffff" },
    }).then((img) => {
      if (active) setDataUrl(img);
    }).catch(() => {});
    return () => { active = false; };
  }, [path]);

  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-campus-line bg-slate-50/80 p-3.5 text-center">
      {dataUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={dataUrl} alt={`${label} 专属二维码`} width={156} height={156} className="rounded-lg bg-white p-1.5 shadow-xs" />
      ) : (
        <div className="campus-skeleton size-[156px] rounded-lg" />
      )}
      <p className="text-[11.5px] text-campus-muted">扫码仅展示车辆颜色品牌与留言入口，不公开电话和车架号</p>
      <Link href={path} className="text-xs font-semibold text-campus-brand hover:underline">
        打开车辆公开页 ›
      </Link>
    </div>
  );
}
