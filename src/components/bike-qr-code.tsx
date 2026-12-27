"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";

export function BikeQrCode({ bikeId, label }: { bikeId: string; label: string }) {
  const [dataUrl, setDataUrl] = useState("");
  const path = `/bikes/${encodeURIComponent(bikeId)}`;

  useEffect(() => {
    const url = typeof window !== "undefined" ? `${window.location.origin}${path}` : path;
    let active = true;
    void QRCode.toDataURL(url, {
      width: 180,
      margin: 1,
      color: { dark: "#17161e", light: "#ffffff" },
    }).then((img) => {
      if (active) setDataUrl(img);
    }).catch(() => {});
    return () => { active = false; };
  }, [path]);

  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-campus-line bg-campus-soft/50 p-3.5 text-center">
      {dataUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={dataUrl} alt={`${label} 专属二维码`} width={156} height={156} className="rounded-lg bg-white p-1.5 shadow-xs" />
      ) : (
        <div className="campus-skeleton size-[156px] rounded-lg" />
      )}
      <p className="text-[11.5px] text-campus-muted">扫码不显示电话和车架号</p>
    </div>
  );
}
