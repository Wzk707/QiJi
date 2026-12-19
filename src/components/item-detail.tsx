"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { campusApi, CampusApiError, getErrorMessage } from "@/lib/api-client";
import { formatItemLocation, type ItemStatus, type MatchResult, type PublicItem } from "@/types/api";
import { useDemoRole } from "./demo-shell";
import { ClaimFlow, ClaimReview } from "./item-claim";
import { formatCampusDate, ItemCard, ItemStatusBadge, itemTypeLabels } from "./item-card";

function RelatedItems({ itemId }: { itemId: string }) {
  const [result, setResult] = useState<MatchResult>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    campusApi.match(itemId, controller.signal)
      .then((value) => { if (!controller.signal.aborted) setResult(value); })
      .catch((error: unknown) => { if (!controller.signal.aborted) setError(getErrorMessage(error)); });
    return () => controller.abort();
  }, [itemId, attempt]);

  return (
    <section className="py-7" aria-labelledby="item-related-heading">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="item-related-heading" className="text-2xl font-semibold">可能匹配的物品</h2>
        {result?.matches.length ? (
          <span className="text-sm text-campus-muted">{result.usedMock ? "本地规则匹配" : "在线 AI 匹配"}</span>
        ) : null}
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
          ? <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="匹配结果">
              {result.matches.map((match) => <li key={match.item.id}><ItemCard item={match.item} match={match} /></li>)}
            </ul>
          : <p className="campus-panel p-5 text-campus-muted">暂时没有找到相近的物品。</p>
      )}
    </section>
  );
}

export function ItemDetail({ id }: { id: string }) {
  const role = useDemoRole();
  const [item, setItem] = useState<PublicItem>();
  const [error, setError] = useState<{ message: string; missing: boolean }>();
  const [attempt, setAttempt] = useState(0);
  const updateStatus = useCallback((status: ItemStatus) => {
    setItem((current) => current && current.status !== status ? { ...current, status } : current);
  }, []);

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

  return (
    <main id="campus-content" tabIndex={-1} className="campus-width py-5 sm:py-8">
      <Link href="/" className="mb-4 inline-flex min-h-12 items-center gap-2 font-medium text-campus-brand hover:underline">
        <span aria-hidden="true">←</span> 返回物品广场
      </Link>
      {!item && !error && <p className="campus-panel p-6" role="status">正在加载物品详情…</p>}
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
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <span className="text-sm font-semibold text-campus-brand">{itemTypeLabels[item.type]}</span>
              <ItemStatusBadge status={item.status} />
              {item.isDemo && <span className="text-sm text-campus-muted">模拟记录</span>}
            </div>
            <h1 className="wrap-break-word text-3xl font-bold tracking-tight sm:text-4xl">{item.title}</h1>
            <div className={`mt-5 grid items-start gap-6 ${item.imageUrl ? "md:grid-cols-2" : ""}`}>
              {item.imageUrl && (
                <Image unoptimized src={item.imageUrl} alt={item.title} width={720} height={420}
                  className="max-h-96 w-full rounded-xl border border-campus-line bg-campus-bg object-contain" />
              )}
              <div className="min-w-0">
                {item.description !== item.title && (
                  <p className="whitespace-pre-wrap wrap-break-word leading-relaxed text-campus-muted">{item.description}</p>
                )}
                <dl className="mt-5 grid grid-cols-2 gap-5 border-t border-campus-line pt-5 sm:grid-cols-4 md:grid-cols-2">
                  <div><dt className="text-sm text-campus-muted">地点</dt><dd className="mt-1 wrap-break-word font-medium">{formatItemLocation(item)}</dd></div>
                  <div><dt className="text-sm text-campus-muted">发生时间</dt><dd className="mt-1 font-medium">
                    <time dateTime={item.occurredAt}>{formatCampusDate(item.occurredAt)}</time>
                  </dd></div>
                  <div><dt className="text-sm text-campus-muted">类别</dt><dd className="mt-1 font-medium">{item.category}</dd></div>
                  {item.color && <div><dt className="text-sm text-campus-muted">颜色</dt><dd className="mt-1 font-medium">{item.color}</dd></div>}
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
              : <ClaimReview item={item} role={role} onChange={setItem} />
          )}
          <RelatedItems itemId={item.id} key={`${item.id}-${item.status === "resolved"}`} />
        </>
      )}
    </main>
  );
}
