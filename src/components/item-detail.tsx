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
            <span className="ai-chip">✦ {result.usedMock ? "标签匹配" : "跨模态向量匹配"}</span>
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

  return (
    <>
      <button
        type="button"
        onClick={() => dialogRef.current?.showModal()}
        className="group relative block w-full overflow-hidden rounded-xl border border-campus-line bg-campus-bg text-left cursor-zoom-in"
        aria-label={`放大查看「${title}」的照片`}
      >
        <Image unoptimized src={src} alt={title} width={720} height={420}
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
          <Image unoptimized src={src} alt={title} width={1280} height={960}
            className="max-h-[80dvh] w-auto max-w-full rounded-lg object-contain" />
        </div>
      </dialog>
    </>
  );
}

export function ItemDetail({ id }: { id: string }) {
  const role = useDemoRole();
  const switchRole = useSwitchDemoRole();
  const [item, setItem] = useState<PublicItem>();
  const [error, setError] = useState<{ message: string; missing: boolean }>();
  const [attempt, setAttempt] = useState(0);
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
          <article className="campus-panel p-5 sm:p-8">
            <div className="mb-3 flex flex-wrap items-center gap-2.5">
              <span className="type-pill" data-type={item.type}>{itemTypeLabels[item.type]}</span>
              <ItemStatusBadge status={item.status} />
              {item.type === "found" && item.canVerify && <span className="ai-chip">✦ AI 防冒领核验</span>}
              {item.isDemo && <span className="rounded-full bg-campus-bg px-2.5 py-0.5 text-xs text-campus-muted">模拟记录</span>}
            </div>
            <h1 className="app-page-title wrap-break-word">{item.title}</h1>
            <div className={`mt-5 grid items-start gap-6 ${item.imageUrl ? "md:grid-cols-2" : ""}`}>
              {item.imageUrl && <ItemPhotoPreview src={item.imageUrl} title={item.title} />}
              <div className="min-w-0">
                {item.description !== item.title && (
                  <p className="whitespace-pre-wrap wrap-break-word leading-relaxed text-campus-muted">{item.description}</p>
                )}
                <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-campus-line pt-5">
                  <div className="rounded-xl bg-campus-bg/75 p-3"><dt className="text-xs font-medium text-campus-muted">地点</dt><dd className="mt-1 wrap-break-word text-sm font-semibold">{formatItemLocation(item)}</dd></div>
                  <div className="rounded-xl bg-campus-bg/75 p-3"><dt className="text-xs font-medium text-campus-muted">发生时间</dt><dd className="mt-1 text-sm font-semibold">
                    <time dateTime={item.occurredAt}>{formatCampusDate(item.occurredAt)}</time>
                  </dd></div>
                  <div className="rounded-xl bg-campus-bg/75 p-3"><dt className="text-xs font-medium text-campus-muted">类别</dt><dd className="mt-1 text-sm font-semibold">{item.category}</dd></div>
                  {item.color && <div className="rounded-xl bg-campus-bg/75 p-3"><dt className="text-xs font-medium text-campus-muted">颜色</dt><dd className="mt-1 text-sm font-semibold">{item.color}</dd></div>}
                </dl>
                {item.tags.length > 0 && (
                  <ul className="mt-5 flex flex-wrap gap-2" aria-label="物品特征">
                    {item.tags.map((tag) => <li className="rounded-full bg-campus-bg px-3 py-1 text-sm" key={tag}>{tag}</li>)}
                  </ul>
                )}
              </div>
            </div>
          </article>
          {item.type === "found" && (
            role === "loser"
              ? <ClaimFlow item={item} onStatus={updateStatus} />
              : (
                <section className="campus-panel mt-5 flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
                  <div className="min-w-0">
                    <h2 className="text-base font-bold sm:text-lg">当前为「{role === "finder" ? "拾主" : "管理员"}」演示视角</h2>
                    <p className="mt-0.5 text-sm text-campus-muted">
                      如需体验失主认领验证流程，可一键切换为「失主」；或在「我的」处理待复核与交接确认。
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2.5">
                    <button type="button" className="campus-button ai-button" onClick={() => switchRole("loser")}>
                      切换为「失主」发起认领
                    </button>
                    <Link className="campus-button campus-button--secondary" href="/me">
                      去「我的」查看进度 →
                    </Link>
                  </div>
                </section>
              )
          )}
          {item.type === "lost" && item.status !== "resolved" && (
            <section className="campus-panel mt-5 space-y-4 p-5 sm:p-6">
              {ownsLost && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-campus-soft/70 p-4">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-campus-deep">这是你发布的寻物启事</p>
                    <p className="mt-0.5 text-xs text-campus-muted">如果物品已经找回，可一键结案，不再参与广场匹配。</p>
                    {resolveError && <p role="alert" className="mt-1 text-xs text-red-800">{resolveError}</p>}
                  </div>
                  <button type="button" className="campus-button shrink-0" disabled={resolving} onClick={() => void markLostResolved()}>
                    {resolving ? "更新中…" : "✓ 我已找回此物"}
                  </button>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold">我捡到了类似物品？</h2>
                  <p className="mt-0.5 text-sm text-campus-muted">一键带入该物品名称、地点与类别发布招领，系统将立即匹配并通知失主。</p>
                </div>
                <Link
                  className="campus-button"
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
                  发布招领并匹配 →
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
