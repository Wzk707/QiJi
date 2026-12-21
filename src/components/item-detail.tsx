"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { campusApi, CampusApiError, getErrorMessage } from "@/lib/api-client";
import { formatItemLocation, type ItemStatus, type MatchResult, type PublicItem } from "@/types/api";
import { MatchCards } from "./match-results";
import { useDemoRole, useSwitchDemoRole } from "./demo-shell";
import { ClaimFlow } from "./item-claim";
import { formatCampusDate, ItemStatusBadge, itemTypeLabels } from "./item-card";

function RelatedItems({ source }: { source: PublicItem }) {
  const [result, setResult] = useState<MatchResult>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    campusApi.match(source.id, controller.signal)
      .then(value => { if (!controller.signal.aborted) setResult(value); })
      .catch((error: unknown) => { if (!controller.signal.aborted) setError(getErrorMessage(error)); });
    return () => controller.abort();
  }, [source, attempt]);

  return (
    <section className="py-7" aria-labelledby="item-related-heading">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 id="item-related-heading" className="text-xl font-bold text-campus-ai sm:text-2xl">可能匹配的物品</h2>
          {result?.matches.length ? (
            <span className="ai-chip">✦ {result.usedMock ? "关键词匹配" : "AI 智能匹配"}</span>
          ) : null}
        </div>
      </div>
      {!result && !error && <p className="text-campus-muted" role="status">正在查找匹配记录…</p>}
      {error && (
        <div className="campus-panel space-y-3 p-5">
          <p role="alert">{error}</p>
          <button className="campus-button campus-button--secondary" type="button" onClick={() => {
            setError("");
            setAttempt(attempt + 1);
          }}>重试匹配</button>
        </div>
      )}
      {result && (
        result.matches.length
          ? <MatchCards matches={result.matches} />
          : <p className="campus-panel p-5 text-campus-muted">暂时没有找到相近的物品。</p>
      )}
    </section>
  );
}

function ItemPhotoPreview({ src, title }: { src: string; title: string }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [retryState, setRetryState] = useState<{ src: string; count: number; waiting: boolean }>({
    src,
    count: 0,
    waiting: false,
  });
  const count = retryState.src === src ? retryState.count : 0;
  const waiting = retryState.src === src && retryState.waiting;
  const maxRetries = 3;
  const resolvedSrc = count > 0 && !src.startsWith("data:")
    ? `${src}${src.includes("?") ? "&" : "?"}r=${count}`
    : src;

  useEffect(() => {
    if (!waiting) return;
    const delay = count === 1 ? 300 : count === 2 ? 900 : 1800;
    const timer = window.setTimeout(() => {
      setRetryState((prev) => (prev.src === src ? { ...prev, waiting: false } : prev));
    }, delay);
    return () => window.clearTimeout(timer);
  }, [src, waiting, count]);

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

  if (count > maxRetries) {
    return (
      <div className="flex h-52 w-full flex-col items-center justify-center gap-2.5 rounded-xl border border-dashed border-campus-line bg-campus-bg/70 px-4 text-center text-sm text-campus-muted">
        <span aria-hidden="true" className="text-2xl opacity-70">🖼️</span>
        <span>照片暂时加载失败</span>
        <button
          type="button"
          className="campus-button campus-button--secondary min-h-9 px-3.5 text-xs"
          onClick={() => setRetryState({ src, count: 1, waiting: false })}
        >
          重新加载照片
        </button>
      </div>
    );
  }

  if (waiting) {
    return (
      <div className="campus-skeleton flex h-56 w-full items-center justify-center rounded-xl text-xs text-campus-muted">
        正在重新加载照片…
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => dialogRef.current?.showModal()}
        className="group relative block w-full overflow-hidden rounded-xl border border-campus-line bg-campus-bg text-left cursor-zoom-in"
        aria-label={`放大查看「${title}」的照片`}
      >
        <Image unoptimized src={resolvedSrc} alt={title} width={720} height={420}
          onError={() => {
            const next = count + 1;
            setRetryState({ src, count: next, waiting: next <= maxRetries });
          }}
          className="max-h-96 w-full object-contain transition-transform duration-200 group-hover:scale-[1.015]" />
        <span className="pointer-events-none absolute right-2.5 bottom-2.5 rounded-full bg-black/55 px-2.5 py-1 text-xs font-medium text-white">
          点击查看大图
        </span>
      </button>
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        className="photo-lightbox"
        {...({ closedby: "any" } as Record<string, string>)}
      >
        <div className="flex items-center justify-between gap-4 border-b border-white/10 px-4 py-3">
          <h1 id={titleId} className="truncate text-sm font-semibold">{title}</h1>
          <form method="dialog">
            <button type="submit" autoFocus aria-label="关闭大图"
              className="inline-grid size-8 place-items-center rounded-full bg-white/15 text-sm text-white hover:bg-white/25 cursor-pointer">
              ✕
            </button>
          </form>
        </div>
        <div className="grid place-items-center overflow-auto p-3 sm:p-5">
          <Image unoptimized src={resolvedSrc} alt={title} width={1280} height={960}
            className="max-h-[80dvh] w-auto max-w-full rounded-lg object-contain" />
        </div>
      </dialog>
    </>
  );
}

export function ItemDetail({ id, initialItem }: { id: string; initialItem?: PublicItem }) {
  const role = useDemoRole();
  const switchRole = useSwitchDemoRole();
  const [item, setItem] = useState<PublicItem | undefined>(initialItem);
  const [error, setError] = useState<{ message: string; missing: boolean }>();
  const [attempt, setAttempt] = useState(0);
  const skipInitialFetch = useRef(Boolean(initialItem));
  const [ownedLostId, setOwnedLostId] = useState<string>();
  const [resolving, setResolving] = useState(false);
  const [resolveError, setResolveError] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);
  const updateStatus = useCallback((status: ItemStatus) => {
    setItem((current) => current && current.status !== status ? { ...current, status } : current);
  }, []);

  async function copyItemLink() {
    const href = window.location.href;
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(href);
        ok = true;
      }
    } catch { /* Fallback for plain HTTP origins. */ }
    if (!ok) {
      try {
        const area = document.createElement("textarea");
        area.value = href;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        ok = document.execCommand("copy");
        document.body.removeChild(area);
      } catch { ok = false; }
    }
    if (ok) {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    }
  }

  useEffect(() => {
    if (skipInitialFetch.current && attempt === 0) {
      skipInitialFetch.current = false;
      return;
    }
    const controller = new AbortController();
    campusApi.item(id, controller.signal)
      .then(({ item }) => { if (!controller.signal.aborted) setItem(item); })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setError({ message: getErrorMessage(error), missing: error instanceof CampusApiError && error.status === 404 });
        }
      });
    return () => controller.abort();
  }, [id, attempt]);

  const canCheckLostOwner = Boolean(item && item.type === "lost" && !item.isDemo && item.status !== "resolved" && role === "loser");
  useEffect(() => {
    if (!canCheckLostOwner || !item) return;
    const itemId = item.id;
    const controller = new AbortController();
    campusApi.me("loser", controller.signal)
      .then((me) => {
        if (!controller.signal.aborted) {
          setOwnedLostId(me.posts.some((post) => post.id === itemId) ? itemId : undefined);
        }
      })
      .catch(() => { if (!controller.signal.aborted) setOwnedLostId(undefined); });
    return () => controller.abort();
  }, [canCheckLostOwner, item]);

  const ownsLost = canCheckLostOwner && ownedLostId === item?.id;

  async function markLostResolved() {
    if (!item || resolving) return;
    setResolving(true);
    setResolveError("");
    try {
      const { item: updated } = await campusApi.resolveLostItem(item.id, role);
      setItem(updated);
      setOwnedLostId(undefined);
    } catch (err) {
      setResolveError(getErrorMessage(err));
    } finally {
      setResolving(false);
    }
  }

  return (
    <main id="campus-content" tabIndex={-1} className="campus-width py-3 sm:py-7">
      <div className="mb-2 flex items-center justify-between gap-2">
        <Link href="/" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-campus-brand hover:underline">
          <span aria-hidden="true">←</span> 返回物品广场
        </Link>
        {item && (
          <button type="button" className="campus-button campus-button--secondary min-h-9 px-3 text-xs"
            onClick={() => void copyItemLink()}>
            {copiedLink ? "链接已复制 ✓" : "复制链接"}
          </button>
        )}
      </div>
      {!item && !error && (
        <div className="campus-panel space-y-4 p-5 sm:p-8" role="status" aria-label="正在加载物品详情">
          <div className="flex gap-2">
            <div className="campus-skeleton h-6 w-20" />
            <div className="campus-skeleton h-6 w-16" />
          </div>
          <div className="campus-skeleton h-9 w-2/3" />
          <div className="grid gap-4 pt-3 md:grid-cols-2">
            <div className="campus-skeleton h-56 w-full" />
            <div className="space-y-3">
              <div className="campus-skeleton h-4 w-full" />
              <div className="campus-skeleton h-4 w-4/5" />
              <div className="grid grid-cols-2 gap-3 pt-4">
                <div className="campus-skeleton h-16" />
                <div className="campus-skeleton h-16" />
              </div>
            </div>
          </div>
        </div>
      )}
      {error && (
        <div className="campus-panel space-y-4 p-6">
          <h1 className="text-2xl font-semibold">{error.missing ? "物品不存在" : "无法加载详情"}</h1>
          <p role="alert">{error.message}</p>
          {!error.missing && (
            <button type="button" className="campus-button" onClick={() => {
              setError(undefined);
              setAttempt(attempt + 1);
            }}>重新加载</button>
          )}
        </div>
      )}
      {item && (
        <>
          <article className="campus-panel p-6 sm:p-9">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5 border-b border-campus-line/80 pb-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="type-pill" data-type={item.type}>{itemTypeLabels[item.type]}</span>
                <ItemStatusBadge status={item.status} type={item.type} />
                {item.type === "found" && item.canVerify && <span className="ai-chip">✦ AI 防冒领核验</span>}
                {item.isDemo && <span className="rounded-full border border-campus-line bg-campus-bg px-2.5 py-0.5 text-xs text-campus-muted">校园模拟记录</span>}
              </div>
              <span className="arch-mono text-campus-muted">ID · {item.id.slice(0, 14)}</span>
            </div>
            <h1 className="app-page-title wrap-break-word">{item.title}</h1>
            <div className={`mt-6 grid items-start gap-7 ${item.imageUrl ? "md:grid-cols-[1.05fr_1fr]" : ""}`}>
              {item.imageUrl && <ItemPhotoPreview src={item.imageUrl} title={item.title} />}
              <div className="min-w-0 space-y-5">
                {item.description !== item.title && (
                  <p className="whitespace-pre-wrap wrap-break-word text-[15px] leading-relaxed text-campus-muted">
                    {item.description}
                  </p>
                )}
                <dl className="rounded-2xl border border-campus-line bg-campus-bg/60 px-4 py-1">
                  <div className="notion-prop-row">
                    <dt className="text-xs font-semibold text-campus-muted">校园地点</dt>
                    <dd className="text-right text-sm font-semibold text-campus-ink">{formatItemLocation(item)}</dd>
                  </div>
                  <div className="notion-prop-row">
                    <dt className="text-xs font-semibold text-campus-muted">发生时间</dt>
                    <dd className="text-right text-sm font-semibold text-campus-ink tabular-nums">
                      <time dateTime={item.occurredAt}>{formatCampusDate(item.occurredAt)}</time>
                    </dd>
                  </div>
                  <div className="notion-prop-row">
                    <dt className="text-xs font-semibold text-campus-muted">物品类别</dt>
                    <dd className="text-right text-sm font-semibold text-campus-ink">{item.category}</dd>
                  </div>
                  {item.color && (
                    <div className="notion-prop-row">
                      <dt className="text-xs font-semibold text-campus-muted">外观颜色</dt>
                      <dd className="text-right text-sm font-semibold text-campus-ink">{item.color}</dd>
                    </div>
                  )}
                  {item.type === "found" && (
                    <div className="notion-prop-row">
                      <dt className="text-xs font-semibold text-campus-muted">隐私保护</dt>
                      <dd className="text-right text-xs font-semibold text-campus-ai">
                        {item.canVerify ? "✦ 联系方式服务端隔离 · 核验通过解锁" : "人工复核确认后解锁联系方式"}
                      </dd>
                    </div>
                  )}
                </dl>
                {item.tags.length > 0 && (
                  <ul className="flex flex-wrap gap-1.5" aria-label="物品特征">
                    {item.tags.map((tag) => (
                      <li className="rounded-full border border-campus-line bg-white px-3 py-1 text-xs font-medium text-campus-muted" key={tag}>
                        # {tag}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </article>
          {item.type === "found" && (
            role === "loser"
              ? <ClaimFlow item={item} onStatus={updateStatus} />
              : (
                <section className="campus-panel mt-5 flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
                  <h2 className="text-sm font-bold sm:text-base">当前为「{role === "finder" ? "拾主" : "管理员"}」视角</h2>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="campus-button ai-button min-h-9 px-3.5 text-xs" onClick={() => switchRole("loser")}>
                      切换失主认领
                    </button>
                    <Link className="campus-button campus-button--secondary min-h-9 px-3.5 text-xs" href="/me">
                      去「我的」查看 →
                    </Link>
                  </div>
                </section>
              )
          )}
          {item.type === "lost" && item.status !== "resolved" && (
            <section className="campus-panel mt-5 space-y-3 p-4 sm:p-5">
              {ownsLost && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-campus-soft/70 p-3.5">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-campus-deep">我发布的寻物启事</p>
                    {resolveError && <p role="alert" className="mt-1 text-xs text-red-800">{resolveError}</p>}
                  </div>
                  <button type="button" className="campus-button min-h-9 shrink-0 px-3.5 text-xs" disabled={resolving} onClick={() => void markLostResolved()}>
                    {resolving ? "更新中…" : "✓ 我已找回"}
                  </button>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-sm font-bold sm:text-base">捡到了类似物品？</h2>
                <Link
                  className="campus-button min-h-9 px-3.5 text-xs"
                  href={{
                    pathname: "/publish",
                    query: {
                      type: "found",
                      title: item.title,
                      ...(item.color ? { color: item.color } : {}),
                      ...(item.campusPlaceId ? { place: item.campusPlaceId } : { location: item.location }),
                      category: item.category,
                    },
                  }}
                >
                  发布招领 →
                </Link>
              </div>
            </section>
          )}
          <RelatedItems source={item} key={`${item.id}-${item.status === "resolved"}`} />
        </>
      )}
    </main>
  );
}
