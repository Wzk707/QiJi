"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { campusApi, CampusApiError, getErrorMessage } from "@/lib/api-client";
import { copyText } from "@/lib/clipboard";
import { formatItemLocation, type ItemStatus, type MatchResult, type PublicItem } from "@/types/api";
import { MatchCards } from "./match-results";
import { useDemoRole, useSwitchDemoRole } from "./demo-shell";
import { ClaimFlow } from "./item-claim";
import { formatCampusDate, ItemStatusBadge, itemTypeLabels } from "./item-card";
import { ErrorBanner } from "./ui/primitives";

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
    <section className="pt-5" aria-labelledby="item-related-heading">
      <h2 id="item-related-heading" className="mb-3 text-base font-bold text-campus-ink">相近记录</h2>
      {!result && !error && <p className="text-sm text-campus-muted" role="status">正在查找相近记录…</p>}
      {error && (
        <ErrorBanner
          message={error}
          retryLabel="重试"
          onRetry={() => {
            setError("");
            setAttempt(attempt + 1);
          }}
        />
      )}
      {result && (
        result.matches.length
          ? <MatchCards matches={result.matches} />
          : <p className="campus-panel p-4 text-sm text-campus-muted">暂时没有相近记录。</p>
      )}
    </section>
  );
}

function ItemPhotoPreview({ src, title }: { src: string; title: string }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [retryState, setRetryState] = useState<{ src: string; count: number; waiting: boolean }>({
    src, count: 0, waiting: false,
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
      <div className="flex h-52 w-full flex-col items-center justify-center gap-2.5 rounded-xl border border-dashed border-campus-line bg-slate-50 px-4 text-center text-sm text-campus-muted">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="1.5" /><path d="m21 15-4.5-4.5L9 18" />
        </svg>
        <span>照片加载失败</span>
        <button type="button" className="campus-button campus-button--secondary min-h-9 px-3.5 text-xs"
          onClick={() => setRetryState({ src, count: 1, waiting: false })}>
          重新加载
        </button>
      </div>
    );
  }

  if (waiting) {
    return <div className="campus-skeleton flex h-56 w-full items-center justify-center rounded-xl text-xs text-campus-muted">正在加载照片…</div>;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => dialogRef.current?.showModal()}
        className="group relative block w-full overflow-hidden rounded-xl border border-campus-line bg-slate-100 text-left cursor-zoom-in"
        aria-label={`放大查看「${title}」的照片`}
      >
        <Image unoptimized src={resolvedSrc} alt={title} width={720} height={420}
          onError={() => {
            const next = count + 1;
            setRetryState({ src, count: next, waiting: next <= maxRetries });
          }}
          className="max-h-88 w-full object-cover transition-transform duration-200 group-hover:scale-[1.01]" />
        <span className="pointer-events-none absolute right-2.5 bottom-2.5 rounded-md bg-[#0e223d]/75 px-2.5 py-1 text-xs font-medium text-white">
          查看大图
        </span>
      </button>
      <dialog ref={dialogRef} aria-labelledby={titleId} className="photo-lightbox" {...({ closedby: "any" } as Record<string, string>)}>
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
    if (await copyText(window.location.href)) {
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
    <main id="campus-content" tabIndex={-1} className="campus-width py-3 pb-10 sm:py-6">
      <div className="mb-2 flex items-center justify-between gap-2">
        <Link href="/" className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-campus-brand hover:underline">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m15 18-6-6 6-6" />
          </svg>
          返回广场
        </Link>
        {item && (
          <button type="button" className="campus-button campus-button--secondary min-h-9 px-3 text-xs"
            onClick={() => void copyItemLink()}>
            {copiedLink ? "已复制链接" : "复制链接"}
          </button>
        )}
      </div>

      {!item && !error && (
        <div className="campus-panel space-y-4 p-5" role="status" aria-label="正在加载物品详情">
          <div className="campus-skeleton h-52 w-full" />
          <div className="campus-skeleton h-7 w-1/2" />
          <div className="campus-skeleton h-4 w-3/4" />
        </div>
      )}

      {error && (
        <div className="campus-panel space-y-3 p-6">
          <h1 className="text-xl font-bold">{error.missing ? "物品不存在" : "无法加载详情"}</h1>
          <p role="alert" className="text-sm text-campus-muted">{error.message}</p>
          {!error.missing && (
            <button type="button" className="campus-button" onClick={() => {
              setError(undefined);
              setAttempt(attempt + 1);
            }}>重新加载</button>
          )}
        </div>
      )}

      {item && (
        <div className="space-y-3.5">
          {item.imageUrl && (
            <div className="relative">
              <ItemPhotoPreview src={item.imageUrl} title={item.title} />
              <div className="pointer-events-none absolute top-3 right-3">
                <ItemStatusBadge status={item.status} type={item.type} />
              </div>
            </div>
          )}

          <article className="campus-panel p-4 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h1 className="text-xl font-bold tracking-tight text-campus-ink sm:text-2xl wrap-break-word">{item.title}</h1>
                <p className="mt-1 text-xs text-campus-muted">
                  {formatItemLocation(item)} · <time dateTime={item.occurredAt}>{formatCampusDate(item.occurredAt)}</time>
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <span className="type-pill" data-type={item.type}>{itemTypeLabels[item.type]}</span>
                {!item.imageUrl && <ItemStatusBadge status={item.status} type={item.type} />}
              </div>
            </div>

            {item.description !== item.title && (
              <p className="mt-3 border-t border-slate-100 pt-3 whitespace-pre-wrap wrap-break-word text-sm leading-relaxed text-slate-700">
                {item.description}
              </p>
            )}

            <dl className="mt-3 border-t border-slate-100 pt-1 text-sm">
              <div className="notion-prop-row">
                <dt className="text-xs font-medium text-campus-muted">物品类别</dt>
                <dd className="font-semibold text-campus-ink">{item.category}</dd>
              </div>
              {item.color && (
                <div className="notion-prop-row">
                  <dt className="text-xs font-medium text-campus-muted">外观颜色</dt>
                  <dd className="font-semibold text-campus-ink">{item.color}</dd>
                </div>
              )}
              {item.isDemo && (
                <div className="notion-prop-row">
                  <dt className="text-xs font-medium text-campus-muted">数据来源</dt>
                  <dd className="text-xs font-medium text-campus-muted">模拟记录</dd>
                </div>
              )}
            </dl>
          </article>

          {item.type === "found" && (
            role === "loser"
              ? <ClaimFlow item={item} onStatus={updateStatus} />
              : (
                <section className="campus-panel flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
                  <h2 className="text-sm font-semibold text-campus-ink">当前为「{role === "finder" ? "拾主" : "管理员"}」视角</h2>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="campus-button min-h-9 px-3.5 text-xs" onClick={() => switchRole("loser")}>
                      切换失主认领
                    </button>
                    <Link className="campus-button campus-button--secondary min-h-9 px-3.5 text-xs" href="/me">
                      查看我的记录 ›
                    </Link>
                  </div>
                </section>
              )
          )}

          {item.type === "lost" && item.status !== "resolved" && (
            <section className="campus-panel space-y-3 p-4 sm:p-5">
              {ownsLost && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-campus-ink">已找回这件物品？</p>
                    {resolveError && <p role="alert" className="mt-1 text-xs text-red-800">{resolveError}</p>}
                  </div>
                  <button type="button" className="campus-button campus-button--primary-blue min-h-9 shrink-0 px-3.5 text-xs" disabled={resolving} onClick={() => void markLostResolved()}>
                    {resolving ? "更新中…" : "标记已找回"}
                  </button>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-sm font-semibold text-campus-ink">捡到了这件物品？</h2>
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
                  发布招领 ›
                </Link>
              </div>
            </section>
          )}

          <RelatedItems source={item} key={`${item.id}-${item.status === "resolved"}`} />
        </div>
      )}
    </main>
  );
}
