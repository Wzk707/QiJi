"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { campusApi, getErrorMessage, itemsQueryString } from "@/lib/api-client";
import { preparePhoto, supportedPhotos } from "@/lib/item-photo";
import {
  CAMPUS_LOCATIONS, ITEM_CATEGORIES, ITEM_STATUSES, campusPlace,
  type CampusPlaceId, type DiscoveryMatch, type ItemListResponse, type ItemsQuery, type PostType,
} from "@/types/api";
import { ItemCard, itemStatusLabels, itemTypeLabels } from "./item-card";
import { MatchCards, MatchScan, scanDuration } from "./match-results";

const boardTypes: Array<{ type: ItemsQuery["type"]; label: string }> = [
  { type: undefined, label: "全部" },
  { type: "found", label: itemTypeLabels.found },
  { type: "lost", label: itemTypeLabels.lost },
];

const hotLandmarks: Array<{ id?: CampusPlaceId; label: string }> = [
  { id: undefined, label: "全部地点" },
  { id: "library", label: "李文正图书馆" },
  { id: "weizhuang-dining", label: "渭庄食堂" },
  { id: "hongwen", label: "弘文楼" },
  { id: "central-field", label: "渭庄操场" },
  { id: "linlu-dorm", label: "林庐宿舍" },
  { id: "east-dining", label: "东区食堂" },
  { id: "engineering", label: "机电楼" },
];

const aiExamples = ["图书馆黑色折叠伞", "食堂白色蓝牙耳机", "操场捡到水杯"];

type BoardResult = { query: ItemsQuery; data: ItemListResponse } | { query: ItemsQuery; error: string };

export function CampusBoard({ initialQuery }: { initialQuery: ItemsQuery }) {
  const hasInitialSearch = Boolean(initialQuery.q || initialQuery.location || initialQuery.category || initialQuery.status);
  const [searchMode, setSearchMode] = useState<"ai" | "filter">(hasInitialSearch ? "filter" : "ai");
  const [query, setQuery] = useState(initialQuery);
  const [draft, setDraft] = useState(initialQuery);
  const [result, setResult] = useState<BoardResult>();
  const [showFilters, setShowFilters] = useState(false);
  const filterButton = useRef<HTMLButtonElement>(null);

  // Unified AI match state
  const [aiText, setAiText] = useState("");
  const [aiFile, setAiFile] = useState<File>();
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiResults, setAiResults] = useState<DiscoveryMatch[]>();
  const [aiLocal, setAiLocal] = useState(false);
  const [aiTargetType, setAiTargetType] = useState<PostType>("found");
  const aiInput = useRef<HTMLInputElement>(null);
  const aiPhoto = useRef<HTMLInputElement>(null);

  const filterCount = [query.location, query.campusPlaceId, query.category, query.status].filter(Boolean).length;
  const current = result?.query === query ? result : undefined;
  const data = current && "data" in current ? current.data : undefined;
  const error = current && "error" in current ? current.error : undefined;

  useEffect(() => {
    const controller = new AbortController();
    campusApi.items(query, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setResult({ query, data }); })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setResult({ query, error: getErrorMessage(error) });
      });
    return () => controller.abort();
  }, [query]);

  function runSearch(next: ItemsQuery) {
    window.history.replaceState(null, "", `/${itemsQueryString(next)}`);
    setQuery(next);
  }

  function submitFilter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    runSearch({ ...draft, type: query.type, q: draft.q?.trim() || undefined });
  }

  function clearSearch() {
    setDraft({});
    runSearch({});
  }

  async function submitAi(event: FormEvent) {
    event.preventDefault();
    if (aiBusy) return;
    setAiError("");
    setAiResults(undefined);
    if (!aiText.trim() && !aiFile) {
      setAiError("请描述物品特征，或点击左侧图标上传照片。");
      aiInput.current?.focus();
      return;
    }
    setAiBusy(true);
    try {
      const match = async () => {
        const image = aiFile ? await preparePhoto(aiFile) : undefined;
        return campusApi.searchMatches({ description: aiText.trim(), imageBase64: image });
      };
      const [res] = await Promise.all([match(), scanDuration()]);
      setAiResults(res.matches);
      setAiLocal(res.usedMock);
      setAiTargetType(res.targetType ?? "found");
    } catch (e) {
      setAiError(e instanceof Error ? e.message : "匹配失败，请重试。");
    } finally {
      setAiBusy(false);
    }
  }

  return (
    <main id="campus-content" className="campus-board" tabIndex={-1}>
      <section className="campus-width pt-4 sm:pt-7" aria-labelledby="board-heading">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3 sm:mb-5">
          <div>
            <p className="text-xs font-semibold tracking-wide text-campus-brand">莆田学院 · 校园失物招领</p>
            <h1 id="board-heading" className="app-page-title mt-0.5">让失物更快回家</h1>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/agent" className="campus-button ai-button min-h-10 px-3.5 text-sm">
              <span aria-hidden="true">✦</span> 问小智
            </Link>
            <Link href="/publish" className="campus-button campus-button--secondary min-h-10 px-3.5 text-sm">
              发布物品
            </Link>
          </div>
        </div>

        <div className={`search-hub ${searchMode === "ai" ? "search-hub--ai" : ""}`}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="search-mode-tabs" role="group" aria-label="搜索模式">
              <button
                type="button"
                data-ai="true"
                aria-pressed={searchMode === "ai"}
                onClick={() => setSearchMode("ai")}
              >
                ✦ AI 智能找物
              </button>
              <button
                type="button"
                aria-pressed={searchMode === "filter"}
                onClick={() => setSearchMode("filter")}
              >
                广场筛选{filterCount > 0 ? ` (${filterCount})` : ""}
              </button>
            </div>
            {searchMode === "ai" && (
              <span className="hidden text-xs text-campus-muted sm:inline">支持一句话描述或发图搜图</span>
            )}
          </div>

          {searchMode === "ai" ? (
            <div>
              <form onSubmit={(e) => { void submitAi(e); }}>
                <fieldset disabled={aiBusy} className="min-w-0 space-y-2.5">
                  <div className="finder-input">
                    <label className="finder-photo-icon" title="上传照片以图搜图">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <rect x="3" y="5" width="18" height="14" rx="2.5" /><circle cx="9" cy="10" r="1.5" /><path d="m21 15-4.5-4.5L9 18" />
                      </svg>
                      <span className="sr-only">上传照片以图搜图</span>
                      <input ref={aiPhoto} type="file" className="sr-only" accept={supportedPhotos.join(",")}
                        onChange={e => setAiFile(e.target.files?.[0])} />
                    </label>
                    <input
                      ref={aiInput}
                      aria-label="描述你丢的东西"
                      maxLength={1000}
                      value={aiText}
                      onChange={e => setAiText(e.target.value)}
                      placeholder="描述物品特征，或点左侧发图"
                    />
                    <button className="campus-button ai-button min-h-9 px-3.5 text-sm" type="submit">匹配</button>
                  </div>

                  {aiFile && (
                    <div className="flex items-center gap-2 text-xs">
                      <span className="truncate rounded-full bg-campus-ai-soft px-2.5 py-1 font-medium text-campus-ai">
                        已选照片：{aiFile.name}
                      </span>
                      <button type="button" className="font-semibold text-campus-muted hover:text-red-700"
                        onClick={() => { setAiFile(undefined); if (aiPhoto.current) aiPhoto.current.value = ""; }}>移除</button>
                    </div>
                  )}

                  {!aiResults && !aiBusy && (
                    <div className="no-scrollbar flex items-center gap-1 overflow-x-auto text-xs text-campus-muted">
                      <span className="shrink-0">试试：</span>
                      {aiExamples.map(example => (
                        <button key={example} className="ai-example shrink-0" type="button"
                          onClick={() => { setAiText(example); aiInput.current?.focus(); }}>
                          {example}
                        </button>
                      ))}
                    </div>
                  )}
                </fieldset>
              </form>

              {aiBusy && <MatchScan />}
              {aiError && <p role="alert" className="mt-2.5 text-sm text-red-800">{aiError}</p>}
              {aiResults && (
                <div className="mt-4 space-y-3 border-t border-campus-line pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p role="status" className="text-sm font-medium text-campus-ink">
                      {aiResults.length
                        ? `找到 ${aiResults.length} 条可能匹配的${aiTargetType === "lost" ? "寻物启事" : "失物招领"}`
                        : `暂未找到相近${aiTargetType === "lost" ? "寻物启事" : "失物招领"}`}
                      <span className="ml-2 text-xs font-normal text-campus-muted">
                        {aiLocal ? "标签匹配" : "跨模态向量"}
                      </span>
                    </p>
                    <button type="button" className="text-xs font-semibold text-campus-muted hover:text-campus-ink"
                      onClick={() => setAiResults(undefined)}>收起结果</button>
                  </div>
                  <MatchCards matches={aiResults} />
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Link className="campus-button ai-button min-h-9 px-3.5 text-xs"
                      href={{
                        pathname: "/agent",
                        query: aiText.trim()
                          ? { q: aiText.trim(), intent: aiTargetType === "lost" ? "found" : "lost" }
                          : { intent: aiTargetType === "lost" ? "found" : "lost" },
                      }}>
                      ✦ 去小智持续监控 →
                    </Link>
                    <Link className="campus-button campus-button--secondary min-h-9 px-3.5 text-xs"
                      href={aiTargetType === "lost"
                        ? { pathname: "/publish", query: { type: "found", description: aiText.trim() } }
                        : { pathname: "/publish", query: { task: "lost", description: aiText.trim() } }}>
                      {aiTargetType === "lost" ? "发布失物招领" : "发布寻物启事"}
                    </Link>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <search>
              <form method="get" onSubmit={submitFilter} aria-label="搜索物品">
                <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-2">
                  <div className="board-search">
                    <label htmlFor="board-query" className="sr-only">关键词搜索</label>
                    <span className="search-mark" aria-hidden="true">
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="11" cy="11" r="7.5" /><path d="m20 20-3.8-3.8" />
                      </svg>
                    </span>
                    <input
                      id="board-query"
                      name="q"
                      type="search"
                      className="campus-control w-full"
                      placeholder="按物品名、地点或关键词筛选"
                      maxLength={160}
                      enterKeyHint="search"
                      value={draft.q ?? ""}
                      onChange={(event) => setDraft({ ...draft, q: event.target.value })}
                    />
                  </div>
                  <button className="campus-button px-4" type="submit">搜索</button>
                  <button className="filter-switch" type="button" ref={filterButton}
                    aria-controls="board-filters" aria-expanded={showFilters}
                    onClick={() => setShowFilters((open) => !open)}>
                    更多{filterCount > 0 ? ` · ${filterCount}` : ""}
                  </button>
                </div>

                <div id="board-filters" hidden={!showFilters} className="mt-3 border-t border-campus-line pt-3">
                  <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[1fr_1fr_1fr_auto_auto]">
                    <div className="flex min-w-0 flex-col gap-1">
                      <label htmlFor="board-location" className="text-xs font-semibold text-campus-muted">区域</label>
                      <select id="board-location" name="location" className="campus-control w-full" value={draft.location ?? ""}
                        onChange={(event) => setDraft({
                          ...draft, campusPlaceId: undefined, location: CAMPUS_LOCATIONS.find((location) => location === event.target.value),
                        })}>
                        <option value="">全部区域</option>
                        {CAMPUS_LOCATIONS.map((location) => <option key={location}>{location}</option>)}
                      </select>
                    </div>
                    <div className="flex min-w-0 flex-col gap-1">
                      <label htmlFor="board-category" className="text-xs font-semibold text-campus-muted">类别</label>
                      <select id="board-category" name="category" className="campus-control w-full" value={draft.category ?? ""}
                        onChange={(event) => setDraft({
                          ...draft, category: ITEM_CATEGORIES.find((category) => category === event.target.value),
                        })}>
                        <option value="">全部类别</option>
                        {ITEM_CATEGORIES.map((category) => <option key={category}>{category}</option>)}
                      </select>
                    </div>
                    <div className="flex min-w-0 flex-col gap-1">
                      <label htmlFor="board-status" className="text-xs font-semibold text-campus-muted">状态</label>
                      <select id="board-status" name="status" className="campus-control w-full" value={draft.status ?? ""}
                        onChange={(event) => setDraft({
                          ...draft, status: ITEM_STATUSES.find((status) => status === event.target.value),
                        })}>
                        <option value="">全部状态</option>
                        {ITEM_STATUSES.map((status) => <option value={status} key={status}>{itemStatusLabels[status]}</option>)}
                      </select>
                    </div>
                    <button type="button" className="campus-button campus-button--secondary" onClick={clearSearch}>重置</button>
                    <button type="button" className="campus-button col-span-2 sm:col-auto" onClick={() => {
                      runSearch({ ...draft, type: query.type, q: draft.q?.trim() || undefined });
                      setShowFilters(false);
                      filterButton.current?.focus();
                    }}>应用</button>
                  </div>
                </div>
              </form>
            </search>
          )}
        </div>
      </section>

      <section className="campus-width py-5 sm:py-7" aria-labelledby="board-items-heading">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 id="board-items-heading" className="text-lg font-bold sm:text-xl">物品广场</h2>
            <p role="status" className="text-xs text-campus-muted">
              {data ? `${data.total} 条` : current ? "" : "加载中…"}
            </p>
            <button
              type="button"
              className="landmark-chip !min-h-7 !px-2.5 !py-0.5 !text-xs"
              aria-pressed={query.status === "open"}
              onClick={() => {
                const nextStatus: ItemsQuery["status"] = query.status === "open" ? undefined : "open";
                const next: ItemsQuery = { ...query, status: nextStatus };
                setDraft((prev) => ({ ...prev, status: nextStatus }));
                runSearch(next);
              }}
            >
              仅看待认领
            </button>
          </div>
          <div className="board-segments w-full sm:w-auto sm:min-w-64" role="group" aria-label="发布类型">
            {boardTypes.map(({ type, label }) => (
              <button
                type="button"
                key={label}
                aria-pressed={query.type === type}
                onClick={() => {
                  if (query.type !== type) {
                    setDraft((current) => ({ ...current, type }));
                    runSearch({ ...query, type });
                  }
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="landmark-strip mb-4" role="group" aria-label="莆田学院热门地标快筛">
          {hotLandmarks.map(({ id, label }) => {
            const active = query.campusPlaceId === id && (id !== undefined || !query.location);
            return (
              <button
                key={label}
                type="button"
                className="landmark-chip"
                aria-pressed={active}
                onClick={() => {
                  const next: ItemsQuery = { ...query, campusPlaceId: id, location: undefined };
                  setDraft({ ...draft, campusPlaceId: id, location: undefined });
                  runSearch(next);
                }}
              >
                {label}
              </button>
            );
          })}
        </div>

        {(query.q || query.location || query.category || query.status || query.campusPlaceId) && (
          <div className="mb-4 flex flex-wrap items-center gap-2" aria-label="已启用筛选">
            {query.q && (
              <button type="button" className="active-filter-pill" onClick={() => {
                const next = { ...query, q: undefined };
                setDraft({ ...draft, q: undefined });
                runSearch(next);
              }}>关键词：{query.q} ×</button>
            )}
            {query.campusPlaceId && (
              <button type="button" className="active-filter-pill" onClick={() => {
                const next = { ...query, campusPlaceId: undefined };
                setDraft({ ...draft, campusPlaceId: undefined });
                runSearch(next);
              }}>{campusPlace(query.campusPlaceId)?.label} ×</button>
            )}
            {query.location && (
              <button type="button" className="active-filter-pill" onClick={() => {
                const next = { ...query, location: undefined };
                setDraft({ ...draft, location: undefined });
                runSearch(next);
              }}>{query.location} ×</button>
            )}
            {query.category && (
              <button type="button" className="active-filter-pill" onClick={() => {
                const next = { ...query, category: undefined };
                setDraft({ ...draft, category: undefined });
                runSearch(next);
              }}>{query.category} ×</button>
            )}
            {query.status && (
              <button type="button" className="active-filter-pill" onClick={() => {
                const next = { ...query, status: undefined };
                setDraft({ ...draft, status: undefined });
                runSearch(next);
              }}>{itemStatusLabels[query.status]} ×</button>
            )}
            <button type="button" className="text-xs font-semibold text-campus-muted hover:text-campus-brand hover:underline"
              onClick={clearSearch}>清除</button>
          </div>
        )}

        <div aria-busy={!current}>
          {!current && (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
              {[0, 1, 2, 3, 4, 5].map((idx) => (
                <li key={idx} className="campus-panel space-y-2.5 p-4">
                  <div className="flex justify-between">
                    <div className="campus-skeleton h-4 w-16" />
                    <div className="campus-skeleton h-4 w-12" />
                  </div>
                  <div className="campus-skeleton h-5 w-3/4" />
                  <div className="campus-skeleton h-4 w-full" />
                  <div className="campus-skeleton h-3.5 w-1/2" />
                </li>
              ))}
            </ul>
          )}
          {error && (
            <div className="campus-panel space-y-3 p-6">
              <p role="alert">{error}</p>
              <button type="button" className="campus-button" onClick={() => runSearch({ ...query })}>重新加载</button>
            </div>
          )}
          {data && (
            data.items.length > 0
              ? <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="物品列表">
                  {data.items.map((item) => <li key={item.id}><ItemCard item={item} /></li>)}
                </ul>
              : <div className="campus-panel space-y-3 p-6 text-center">
                  <p className="text-sm text-campus-muted">没有找到符合条件的物品</p>
                  <button type="button" className="campus-button campus-button--secondary" onClick={clearSearch}>查看全部</button>
                </div>
          )}
        </div>
      </section>
    </main>
  );
}
