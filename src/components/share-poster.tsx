"use client";

import { useEffect, useId, useRef, useState } from "react";
import { formatItemLocation, type PublicItem } from "@/types/api";
import { formatCampusDate, itemStatusLabels, itemTypeLabels } from "./item-card";

function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number, maxLines: number) {
  const chars = Array.from(text);
  let line = "";
  let lineIndex = 0;
  for (const ch of chars) {
    if (ch === "\n") {
      ctx.fillText(line, x, y + lineIndex * lineHeight);
      line = "";
      lineIndex++;
      if (lineIndex >= maxLines) return lineIndex;
      continue;
    }
    const next = line + ch;
    if (ctx.measureText(next).width > maxWidth && line) {
      if (lineIndex === maxLines - 1) {
        ctx.fillText(line.slice(0, -1) + "…", x, y + lineIndex * lineHeight);
        return maxLines;
      }
      ctx.fillText(line, x, y + lineIndex * lineHeight);
      line = ch;
      lineIndex++;
    } else {
      line = next;
    }
  }
  if (line) {
    ctx.fillText(line, x, y + lineIndex * lineHeight);
    lineIndex++;
  }
  return lineIndex;
}

function drawRoundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.closePath();
}

async function renderPoster(canvas: HTMLCanvasElement, item: PublicItem, pageUrl: string) {
  const width = 750;
  const height = item.imageUrl ? 1040 : 820;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const isFound = item.type === "found";
  const font = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';

  // Canvas backdrop
  ctx.fillStyle = "#f4f7f5";
  ctx.fillRect(0, 0, width, height);

  // Header banner
  const grad = ctx.createLinearGradient(0, 0, width, 210);
  grad.addColorStop(0, "#0b3d37");
  grad.addColorStop(1, "#12685c");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, 200);

  // Brand pill
  ctx.fillStyle = "rgba(255,255,255,0.16)";
  drawRoundedRect(ctx, 48, 38, 224, 38, 19);
  ctx.fill();
  ctx.fillStyle = "#d9f5ec";
  ctx.font = `600 20px ${font}`;
  ctx.fillText("莆田学院 · 智寻校园", 68, 64);

  // Type badge on top-right
  ctx.fillStyle = isFound ? "#e6f5ee" : "#fff3e6";
  drawRoundedRect(ctx, width - 196, 38, 148, 40, 20);
  ctx.fill();
  ctx.fillStyle = isFound ? "#0b5d4e" : "#9a4a08";
  ctx.font = `700 22px ${font}`;
  ctx.textAlign = "center";
  ctx.fillText(itemTypeLabels[item.type], width - 122, 66);
  ctx.textAlign = "left";

  // Header main headline
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 38px ${font}`;
  wrapText(ctx, item.title, 48, 132, width - 96, 46, 2);

  // Main white card
  const cardTop = 178;
  const cardHeight = height - cardTop - 44;
  ctx.fillStyle = "#ffffff";
  ctx.shadowColor = "rgba(15, 41, 36, 0.08)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  drawRoundedRect(ctx, 36, cardTop, width - 72, cardHeight, 28);
  ctx.fill();
  ctx.shadowColor = "transparent";

  let cursorY = cardTop + 36;

  // Optional item photo
  if (item.imageUrl) {
    try {
      const img = new window.Image();
      img.crossOrigin = "anonymous";
      img.src = item.imageUrl;
      await img.decode();
      const boxX = 64;
      const boxW = width - 128;
      const boxH = 340;
      ctx.save();
      drawRoundedRect(ctx, boxX, cursorY, boxW, boxH, 20);
      ctx.clip();
      const ratio = Math.max(boxW / img.naturalWidth, boxH / img.naturalHeight);
      const dw = img.naturalWidth * ratio;
      const dh = img.naturalHeight * ratio;
      ctx.drawImage(img, boxX + (boxW - dw) / 2, cursorY + (boxH - dh) / 2, dw, dh);
      ctx.restore();
      cursorY += boxH + 34;
    } catch {
      cursorY += 8;
    }
  }

  // Metadata cards (Location & Time)
  const metaW = (width - 128 - 20) / 2;
  const metaItems = [
    ["校园地点", formatItemLocation(item)],
    ["发生时间", formatCampusDate(item.occurredAt)],
    ["物品类别", item.category + (item.color ? ` · ${item.color}` : "")],
    ["当前状态", itemStatusLabels[item.status]],
  ];

  for (let i = 0; i < metaItems.length; i++) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const mx = 64 + col * (metaW + 20);
    const my = cursorY + row * 94;
    ctx.fillStyle = "#f5f8f6";
    drawRoundedRect(ctx, mx, my, metaW, 80, 16);
    ctx.fill();
    ctx.fillStyle = "#567069";
    ctx.font = `600 18px ${font}`;
    ctx.fillText(metaItems[i][0], mx + 18, my + 30);
    ctx.fillStyle = "#0f2924";
    ctx.font = `700 22px ${font}`;
    wrapText(ctx, metaItems[i][1], mx + 18, my + 60, metaW - 36, 26, 1);
  }
  cursorY += 206;

  // Public description
  if (item.description && item.description !== item.title) {
    ctx.fillStyle = "#4b655f";
    ctx.font = `500 22px ${font}`;
    const lines = wrapText(ctx, item.description, 64, cursorY, width - 128, 34, 3);
    cursorY += lines * 34 + 18;
  }

  // Tags
  if (item.tags.length > 0) {
    let tx = 64;
    ctx.font = `600 19px ${font}`;
    for (const tag of item.tags.slice(0, 5)) {
      const label = `#${tag}`;
      const tw = ctx.measureText(label).width + 28;
      if (tx + tw > width - 64) break;
      ctx.fillStyle = "#f3effd";
      drawRoundedRect(ctx, tx, cursorY - 22, tw, 36, 18);
      ctx.fill();
      ctx.fillStyle = "#5b3fc4";
      ctx.fillText(label, tx + 14, cursorY + 3);
      tx += tw + 12;
    }
  }

  // Footer strip (AI anti-fraud protection notice + URL)
  const footerY = cardTop + cardHeight - 96;
  ctx.strokeStyle = "#e3ece7";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(64, footerY);
  ctx.lineTo(width - 64, footerY);
  ctx.stroke();

  ctx.fillStyle = "#5b3fc4";
  ctx.font = `700 20px ${font}`;
  ctx.fillText("✦ 智寻校园 · AI 跨模态匹配与防冒领核验", 64, footerY + 38);

  ctx.fillStyle = "#627b74";
  ctx.font = `500 17px ${font}`;
  const displayUrl = pageUrl.replace(/^https?:\/\//, "").slice(0, 54);
  ctx.fillText(`访问核验认领：${displayUrl}`, 64, footerY + 68);
}

export function SharePosterButton({ item }: { item: PublicItem }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const titleId = useId();
  const [copied, setCopied] = useState(false);

  // Light-dismiss fallback for browsers without native <dialog closedby="any">
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || "closedBy" in HTMLDialogElement.prototype) return;
    let pressedOutside = false;
    const outside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onDown = (e: PointerEvent) => { pressedOutside = outside(e); };
    const onUp = (e: PointerEvent) => { if (pressedOutside && outside(e)) dialog.close(); };
    dialog.addEventListener("pointerdown", onDown);
    dialog.addEventListener("pointerup", onUp);
    return () => {
      dialog.removeEventListener("pointerdown", onDown);
      dialog.removeEventListener("pointerup", onUp);
    };
  }, []);

  function openPoster() {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    if (canvasRef.current) {
      void renderPoster(canvasRef.current, item, window.location.href);
    }
  }

  function downloadPoster() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement("a");
    link.download = `智寻校园-${item.title}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  }

  async function copyShareText() {
    const text = [
      `【${itemTypeLabels[item.type]} · 莆田学院智寻校园】${item.title}`,
      `地点：${formatItemLocation(item)}`,
      `时间：${formatCampusDate(item.occurredAt)}`,
      item.description !== item.title ? `描述：${item.description}` : "",
      `核验认领链接：${window.location.href}`,
    ].filter(Boolean).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch { /* Clipboard optional */ }
  }

  return (
    <>
      <button type="button" className="campus-button campus-button--secondary" onClick={openPoster}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" /><polyline points="16 6 12 2 8 6" /><line x1="12" y1="2" x2="12" y2="15" />
        </svg>
        生成分享海报
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        className="poster-dialog"
        {...({ closedby: "any" } as Record<string, string>)}
      >
        <div className="poster-dialog-head">
          <h1 id={titleId} className="text-lg font-bold">校园分享海报</h1>
          <form method="dialog">
            <button type="submit" className="poster-close-btn" aria-label="关闭弹窗">✕</button>
          </form>
        </div>
        <div className="poster-preview">
          <canvas ref={canvasRef} className="h-auto max-h-[60dvh] w-auto max-w-full rounded-2xl shadow-md" />
        </div>
        <div className="poster-dialog-actions">
          <button type="button" className="campus-button" autoFocus onClick={downloadPoster}>
            保存海报图片
          </button>
          <button type="button" className="campus-button campus-button--secondary" onClick={() => void copyShareText()}>
            {copied ? "已复制分享文案 ✓" : "复制群聊文案"}
          </button>
        </div>
      </dialog>
    </>
  );
}
