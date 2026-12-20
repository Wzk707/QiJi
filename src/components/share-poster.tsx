"use client";

import { useEffect, useId, useRef, useState } from "react";
import { formatItemLocation, type PublicItem } from "@/types/api";
import { formatCampusDate, itemStatusLabels, itemTypeLabels } from "./item-card";

function computeLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const ch of Array.from(text)) {
    if (ch === "\n") {
      lines.push(line);
      line = "";
      if (lines.length >= maxLines) return lines;
      continue;
    }
    const next = line + ch;
    if (ctx.measureText(next).width > maxWidth && line) {
      if (lines.length === maxLines - 1) {
        lines.push(line.slice(0, -1) + "…");
        return lines;
      }
      lines.push(line);
      line = ch;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawLines(ctx: CanvasRenderingContext2D, lines: string[], x: number, y: number, lineHeight: number) {
  lines.forEach((line, index) => ctx.fillText(line, x, y + index * lineHeight));
}

function drawRoundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.closePath();
}

async function loadImage(src?: string): Promise<HTMLImageElement | undefined> {
  if (!src) return undefined;
  try {
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.src = src;
    await img.decode();
    return img.naturalWidth > 0 && img.naturalHeight > 0 ? img : undefined;
  } catch {
    return undefined;
  }
}

async function copyTextSafe(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Fall through to legacy selection copy for plain HTTP origins.
  }
  try {
    const area = document.createElement("textarea");
    area.value = value;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

function safeFileName(title: string): string {
  const cleaned = title.replace(/[\\/:*?"<>|\s]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);
  return `智寻校园-${cleaned || "物品"}.png`;
}

async function renderPoster(canvas: HTMLCanvasElement, item: PublicItem, pageUrl: string) {
  const width = 750;
  const font = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // Decode optional photo first so a failed image cleanly collapses to the no-photo layout.
  const loadedPhoto = await loadImage(item.imageUrl);
  const isFound = item.type === "found";
  const contentWidth = width - 128;

  // Measure text blocks before sizing the canvas to prevent overlap or dead whitespace.
  ctx.font = `800 36px ${font}`;
  const titleLines = computeLines(ctx, item.title, width - 96, 2);
  const headerHeight = titleLines.length > 1 ? 234 : 196;
  const cardTop = headerHeight - 16;

  ctx.font = `700 22px ${font}`;
  const locationLines = computeLines(ctx, formatItemLocation(item), contentWidth - 36, 2);
  const locationBoxH = locationLines.length > 1 ? 104 : 80;

  const hasDesc = Boolean(item.description && item.description !== item.title);
  ctx.font = `500 22px ${font}`;
  const descLines = hasDesc ? computeLines(ctx, item.description, contentWidth, 3) : [];
  const hasTags = item.tags.length > 0;

  let measuredY = cardTop + 36;
  const photoBoxH = 340;
  if (loadedPhoto) measuredY += photoBoxH + 28;
  measuredY += locationBoxH + 16; // full-width location box
  measuredY += 82 + 24; // 3-col meta row
  if (descLines.length) measuredY += descLines.length * 34 + 18;
  if (hasTags) measuredY += 48;
  const footerY = measuredY + 14;
  const cardHeight = footerY + 96 - cardTop;
  const height = cardTop + cardHeight + 36;

  canvas.width = width;
  canvas.height = height;

  // Canvas backdrop
  ctx.fillStyle = "#f4f7f5";
  ctx.fillRect(0, 0, width, height);

  // Header banner
  const grad = ctx.createLinearGradient(0, 0, width, headerHeight);
  grad.addColorStop(0, "#0b3d37");
  grad.addColorStop(1, "#12685c");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, headerHeight);

  // Brand pill
  ctx.fillStyle = "rgba(255,255,255,0.16)";
  drawRoundedRect(ctx, 48, 36, 224, 38, 19);
  ctx.fill();
  ctx.fillStyle = "#d9f5ec";
  ctx.font = `600 20px ${font}`;
  ctx.fillText("莆田学院 · 智寻校园", 68, 62);

  // Type badge on top-right
  ctx.fillStyle = isFound ? "#e6f5ee" : "#fff3e6";
  drawRoundedRect(ctx, width - 196, 36, 148, 40, 20);
  ctx.fill();
  ctx.fillStyle = isFound ? "#0b5d4e" : "#9a4a08";
  ctx.font = `700 22px ${font}`;
  ctx.textAlign = "center";
  ctx.fillText(itemTypeLabels[item.type], width - 122, 64);
  ctx.textAlign = "left";

  // Header headline (1 or 2 lines, never touches cardTop)
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 36px ${font}`;
  drawLines(ctx, titleLines, 48, 128, 44);

  // Main white card
  ctx.fillStyle = "#ffffff";
  ctx.shadowColor = "rgba(15, 41, 36, 0.08)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  drawRoundedRect(ctx, 36, cardTop, width - 72, cardHeight, 28);
  ctx.fill();
  ctx.shadowColor = "transparent";

  let cursorY = cardTop + 36;

  // Optional item photo
  if (loadedPhoto) {
    const boxX = 64;
    ctx.save();
    drawRoundedRect(ctx, boxX, cursorY, contentWidth, photoBoxH, 20);
    ctx.clip();
    const ratio = Math.max(contentWidth / loadedPhoto.naturalWidth, photoBoxH / loadedPhoto.naturalHeight);
    const dw = loadedPhoto.naturalWidth * ratio;
    const dh = loadedPhoto.naturalHeight * ratio;
    ctx.drawImage(loadedPhoto, boxX + (contentWidth - dw) / 2, cursorY + (photoBoxH - dh) / 2, dw, dh);
    ctx.restore();
    cursorY += photoBoxH + 28;
  }

  // Full-width location card (allows 2 lines so landmark + detail are never lost)
  ctx.fillStyle = "#f5f8f6";
  drawRoundedRect(ctx, 64, cursorY, contentWidth, locationBoxH, 16);
  ctx.fill();
  ctx.fillStyle = "#567069";
  ctx.font = `600 17px ${font}`;
  ctx.fillText("校园地点", 82, cursorY + 28);
  ctx.fillStyle = "#0f2924";
  ctx.font = `700 22px ${font}`;
  drawLines(ctx, locationLines, 82, cursorY + 58, 28);
  cursorY += locationBoxH + 16;

  // 3-column compact metadata row
  const colGap = 14;
  const colW = (contentWidth - colGap * 2) / 3;
  const metaRow: Array<[string, string]> = [
    ["发生时间", formatCampusDate(item.occurredAt)],
    ["物品类别", item.category + (item.color ? ` · ${item.color}` : "")],
    ["当前状态", itemStatusLabels[item.status]],
  ];
  metaRow.forEach(([label, val], idx) => {
    const mx = 64 + idx * (colW + colGap);
    ctx.fillStyle = "#f5f8f6";
    drawRoundedRect(ctx, mx, cursorY, colW, 82, 16);
    ctx.fill();
    ctx.fillStyle = "#567069";
    ctx.font = `600 16px ${font}`;
    ctx.fillText(label, mx + 14, cursorY + 28);
    ctx.fillStyle = "#0f2924";
    ctx.font = `700 19px ${font}`;
    const singleLine = computeLines(ctx, val, colW - 28, 1);
    drawLines(ctx, singleLine, mx + 14, cursorY + 60, 22);
  });
  cursorY += 82 + 24;

  // Public description
  if (descLines.length) {
    ctx.fillStyle = "#4b655f";
    ctx.font = `500 22px ${font}`;
    drawLines(ctx, descLines, 64, cursorY + 6, 34);
    cursorY += descLines.length * 34 + 18;
  }

  // Tags
  if (hasTags) {
    let tx = 64;
    ctx.font = `600 19px ${font}`;
    for (const tag of item.tags.slice(0, 5)) {
      const label = `#${tag}`;
      const tw = ctx.measureText(label).width + 28;
      if (tx + tw > width - 64) break;
      ctx.fillStyle = "#f3effd";
      drawRoundedRect(ctx, tx, cursorY - 6, tw, 36, 18);
      ctx.fill();
      ctx.fillStyle = "#5b3fc4";
      ctx.fillText(label, tx + 14, cursorY + 19);
      tx += tw + 12;
    }
  }

  // Footer strip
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
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");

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
    setCopyState("idle");
    dialog.showModal();
    if (canvasRef.current) {
      void renderPoster(canvasRef.current, item, window.location.href);
    }
  }

  function downloadPoster() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement("a");
    link.download = safeFileName(item.title);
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
    const ok = await copyTextSafe(text);
    setCopyState(ok ? "copied" : "failed");
    window.setTimeout(() => setCopyState("idle"), 2500);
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
            {copyState === "copied" ? "已复制分享文案 ✓" : copyState === "failed" ? "复制失败，请手动复制" : "复制群聊文案"}
          </button>
        </div>
      </dialog>
    </>
  );
}
