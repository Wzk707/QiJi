"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { campusApi, getErrorMessage, itemsQueryString } from "@/lib/api-client";
import { preparePhoto, supportedPhotos } from "@/lib/item-photo";
import {
  CAMPUS_LOCATIONS, ITEM_CATEGORIES, ITEM_STATUSES, campusPlace,
  type CampusPlaceId, type DiscoveryMatch, type ItemListResponse, type ItemsQuery, type PostType,
} from "@/types/api";
import { ItemCard, ItemRow, itemStatusLabels, itemTypeLabels } from "./item-card";
import { MatchCards, MatchScan, scanDuration } from "./match-results";
import { EmptyState, ErrorBanner, LoadingCardGrid } from "./ui/primitives";

const boardTypes: Array<{ type: ItemsQuery["type"]; label: string }> = [
  { type: undefined, label: "全部" },
  { type: "found", label: "招领" },
  { type: "lost", label: "寻物" },
];

const quickLandmarks: Array<{ id?: CampusPlaceId; label: string }> = [
  { id: undefined, label: "全部地点" },
  { id: "library", label: "李文正图书馆" },
  { id: "weizhuang-dining", label: "渭庄食堂" },
  { id: "hongwen", label: "弘文楼" },
  { id: "central-field", label: "渭庄操场" },
  { id: "linlu-dorm", label: "林庐宿舍" },
  { id: "east-dining", label: "东区食堂" },
];

const quickAiExamples = [
  "图书馆黑色折叠伞",
  "食堂白色蓝牙耳机",
  "弘文楼校园卡套",
] as const;

type BoardResult = { query: ItemsQuery; data: ItemListResponse } | { query: ItemsQuery; error: string };

export function CampusBoard({
  initialQuery,
  initialData,
}: {
  initialQuery: ItemsQuery;
  initialData?: ItemListResponse;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [draft, setDraft] = useState(initialQuery);
  const [result, setResult] = useState<BoardResult | undefined>(
    initialData ? { query: initialQuery, data: initialData } : undefined,
  );
  const [slowLoading, setSlowLoading] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [viewMode, setViewMode] = useState<"gallery" | "list">("gallery");
  const filterButton = useRef<HTMLButtonElement>(null);
  const skipFirstFetch = useRef(Boolean(initialData));

  // Unified top search bar (AI cross-modal match + optional keyword filter)
  const [searchText, setSearchText] = useState(initialQuery.q ?? "");
  const [aiFile, setAiFile] = useState<File>();
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiFallbackNote, setAiFallbackNote] = useState("");
  const [aiResults, setAiResults] = useState<DiscoveryMatch[]>();
  const [aiLocal, setAiLocal] = useState(false);
  const [aiTargetType, setAiTargetType] = useState<PostType>("found");
  const searchInput = useRef<HTMLInputElement>(null);
  const aiPhoto = useRef<HTMLInputElement>(null);

  const filterCount = [query.location, query.campusPlaceId, query.category, query.status && query.status !== "open" ? query.status : undefined].filter(Boolean).length;
  const current = result?.query === query ? result : undefined;
  const data = current && "data" in current ? current.data : undefined;
  const error = current && "error" in current ? current.error : undefined;

  useEffect(() => {
    if (skipFirstFetch.current) {
      skipFirstFetch.current = false;
      return;
    }
    const controller = new AbortController();
    const slowTimer = window.setTimeout(() => setSlowLoading(true), 3000);
    const timeoutTimer = window.setTimeout(() => controller.abort(), 12000);
    campusApi.items(query, controller.signal)
      .then((data) => {
        window.clearTimeout(slowTimer);
        window.clearTimeout(timeoutTimer);
        if (!controller.signal.aborted) {
          setSlowLoading(false);
          setResult({ query, data });
        }
      })
      .catch((error: unknown) => {
        window.clearTimeout(slowTimer);
        window.clearTimeout(timeoutTimer);
        setSlowLoading(false);
        if (!controller.signal.aborted) {
          setResult({ query, error: getErrorMessage(error) });
        } else {
          setResult((prev) => (prev?.query === query ? prev : { query, error: "加载超时，请点击重试。" }));
        }
      });
    return () => {
      window.clearTimeout(slowTimer);
      window.clearTimeout(timeoutTimer);
      controller.abort();
    };
  }, [query]);

  function runSearch(next: ItemsQuery) {
    window.history.replaceState(null, "", `/${itemsQueryString(next)}`);
    setQuery(next);
  }

  function clearAll() {
    setDraft({});
    setSearchText("");
    setAiFile(undefined);
    setAiResults(undefined);
    setAiError("");
    setAiFallbackNote("");
    if (aiPhoto.current) aiPhoto.current.value = "";
    runSearch({});
  }

  async function runAiQuery(queryText: string, file?: File) {
    if (aiBusy) return;
    setAiError("");
    setAiFallbackNote("");
    setAiResults(undefined);
    const trimmed = queryText.trim();
    if (!trimmed && !file) {
      if (query.q) {
        setDraft((prev) => ({ ...prev, q: undefined }));
        runSearch({ ...query, q: undefined });
      }
      searchInput.current?.focus();
      return;
    }
    setAiBusy(true);
    try {
      const match = async () => {
        const image = file ? await preparePhoto(file) : undefined;
        return campusApi.searchMatches({ description: trimmed, imageBase64: image });
      };
      const [res] = await Promise.all([match(), scanDuration()]);
      setAiResults(res.matches);
      setAiLocal(res.usedMock);
      setAiTargetType(res.targetType ?? "found");
    } catch (e) {
      if (trimmed) {
        try {
          const fallback = await campusApi.items({ q: trimmed });
          setDraft((prev) => ({ ...prev, q: trimmed }));
          setResult({ query: { ...query, q: trimmed }, data: fallback });
          window.history.replaceState(null, "", `/${itemsQueryString({ ...query, q: trimmed })}`);
          setQuery({ ...query, q: trimmed });
          setAiFallbackNote(`AI 匹配暂不可用，已自动切换为关键词检索（找到 ${fallback.total} 条）。`);
          return;
        } catch {
          // Fall through to show error if keyword fallback also fails.
        }
      }
      setAiError(e instanceof Error ? e.message : "匹配失败，请重试。");
    } finally {
      setAiBusy(false);
    }
  }

  async function submitAi(event: FormEvent) {
    event.preventDefault();
    await runAiQuery(searchText, aiFile);
  }

  return (
    <main id="campus-content" className="campus-board" tabIndex={-1}>
      <section className="campus-width space-y-2.5 pt-3 pb-1.5 sm:space-y-3 sm:pt-6 sm:pb-2" aria-label="寻找失物与发布入口">
        <h1 className="sr-only">智寻校园失物招领广场</h1>
        <form onSubmit={(e) => { void submitAi(e); }} className="spot-search-wrap">
          <fieldset disabled={aiBusy} className="min-w-0">
            <div className="spot-search">
              <label className="finder-photo-icon" title="上传照片以图搜图">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="3" y="5" width="18" height="14" rx="2.5" /><circle cx="9" cy="10" r="1.5" /><path d="m21 15-4.5-4.5L9 18" />
                </svg>
                <span className="sr-only">上传照片以图搜图</span>
                <input ref={aiPhoto} type="file" className="sr-only" accept={supportedPhotos.join(",")}
                  onChange={e => setAiFile(e.target.files?.[0])} />
              </label>
              <input
                ref={searchInput}
                type="search"
                aria-label="搜失物、发照片，或描述捡到的物品"
                maxLength={1000}
                value={searchText}
                onChange={e => setSearchText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.nativeEvent.isComposing || e.keyCode === 229)) {
                    e.preventDefault();
                  }
                }}
                placeholder="搜失物、传图或说“捡到…”"
              />
              <button className="spot-search-btn" type="submit">
                <span aria-hidden="true">✦</span> AI 找物
              </button>
            </div>
          </fieldset>
        </form>

        <div className="action-hub" aria-label="主要入口">
          <Link href="/agent" className="action-tile action-tile--ai">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="action-tile-icon bg-campus-ai text-white" aria-hidden="true">✦</span>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-campus-ink">问小智找失物</p>
                <p className="truncate text-xs text-campus-ai">对话 · 识图 · 持续监控</p>
              </div>
            </div>
            <span className="shrink-0 text-sm font-bold text-campus-ai" aria-hidden="true">→</span>
          </Link>
          <Link href="/publish" className="action-tile action-tile--brand">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="action-tile-icon bg-campus-brand text-white" aria-hidden="true">+</span>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-campus-ink">发布寻物 / 招领</p>
                <p className="truncate text-xs text-campus-deep">拍图 AI 帮填 · 立即匹配</p>
              </div>
            </div>
            <span className="shrink-0 text-sm font-bold text-campus-brand" aria-hidden="true">→</span>
          </Link>
        </div>

        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pt-0.5" role="group" aria-label="快捷地标">
          {quickLandmarks.map(({ id, label }) => {
            const active = query.campusPlaceId === id && (id !== undefined || !query.location);
            return (
              <button
                key={label}
                type="button"
                className="clean-pill shrink-0"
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
          <span className="mx-1 hidden h-4 w-px bg-campus-line md:inline-block" aria-hidden="true" />
          <div className="hidden shrink-0 items-center gap-1 md:flex" aria-label="快捷 AI 搜索">
            {quickAiExamples.map((sample) => (
              <button
                key={sample}
                type="button"
                className="ai-example"
                disabled={aiBusy}
                onClick={() => {
                  setSearchText(sample);
                  void runAiQuery(sample, aiFile);
                }}
              >
                ✦ {sample}
              </button>
            ))}
          </div>
        </div>

        {aiFile && (
          <div className="mt-2 flex items-center gap-2 px-1 text-xs">
            <span className="truncate rounded-full bg-campus-ai-soft px-2.5 py-1 font-medium text-campus-ai">
              已选照片：{aiFile.name}
            </span>
            <button type="button" className="font-semibold text-campus-muted hover:text-red-700"
              onClick={() => { setAiFile(undefined); if (aiPhoto.current) aiPhoto.current.value = ""; }}>移除</button>
          </div>
        )}

        {aiBusy && <div className="mt-3 px-1"><MatchScan /></div>}
        {aiFallbackNote && (
          <p role="status" className="mt-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs font-medium text-amber-900">
            {aiFallbackNote}
          </p>
        )}
        {aiError && <p role="alert" className="mt-2.5 px-1 text-sm text-red-800">{aiError}</p>}

        {aiResults && (
          <div className="campus-panel mt-3.5 space-y-3 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p role="status" className="text-sm font-semibold text-campus-ink">
                {aiResults.length
                  ? `✦ 找到 ${aiResults.length} 条可能匹配的${aiTargetType === "lost" ? "寻物启事" : "失物招领"}`
                  : `暂未找到相近${aiTargetType === "lost" ? "寻物启事" : "失物招领"}`}
                <span className="ml-2 text-xs font-normal text-campus-muted">
                  {aiLocal ? "关键词匹配" : "AI 智能匹配"}
                </span>
              </p>
              <button type="button" className="text-xs font-semibold text-campus-muted hover:text-campus-ink"
                onClick={() => setAiResults(undefined)}>收起</button>
            </div>
            <MatchCards matches={aiResults} />
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Link className="campus-button ai-button min-h-9 px-3.5 text-xs"
                href={{
                  pathname: "/agent",
                  query: searchText.trim()
                    ? { q: searchText.trim(), intent: aiTargetType === "lost" ? "found" : "lost" }
                    : { intent: aiTargetType === "lost" ? "found" : "lost" },
                }}>
                ✦ 交给小智持续监控 →
              </Link>
              <Link className="campus-button campus-button--secondary min-h-9 px-3.5 text-xs"
                href={aiTargetType === "lost"
                  ? { pathname: "/publish", query: { type: "found", description: searchText.trim(), ...(searchText.trim().length <= 16 ? { title: searchText.trim() } : {}) } }
                  : { pathname: "/publish", query: { type: "lost", description: searchText.trim(), ...(searchText.trim().length <= 16 ? { title: searchText.trim() } : {}) } }}>
                {aiTargetType === "lost" ? "去发布失物招领" : "去发布寻物启事"}
              </Link>
            </div>
          </div>
        )}
      </section>

      <section className="campus-width pt-2 pb-10 sm:pt-4 sm:pb-14" aria-labelledby="board-items-heading">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5 border-b border-campus-line pb-3.5">
          <div className="flex items-center gap-2.5">
            <h2 id="board-items-heading" className="sr-only">校园失物招领动态列表</h2>
            <div className="clean-tabs" role="group" aria-label="发布类型">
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
            <span role="status" className="text-xs font-medium text-campus-muted tabular-nums">
              {data ? `${data.total} 条 · 最新` : ""}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              className="clean-pill"
              title="仅显示待认领（招领）与待找回（寻物）的未结案记录"
              aria-pressed={query.status === "open"}
              onClick={() => {
                const nextStatus: ItemsQuery["status"] = query.status === "open" ? undefined : "open";
                setDraft((prev) => ({ ...prev, status: nextStatus }));
                runSearch({ ...query, status: nextStatus });
              }}
            >
              仅看待处理
            </button>
            <button
              type="button"
              ref={filterButton}
              className="clean-pill"
              aria-controls="board-filters"
              aria-expanded={showFilters}
              aria-pressed={showFilters || filterCount > 0}
              onClick={() => setShowFilters((open) => !open)}
            >
              筛选{filterCount > 0 ? ` · ${filterCount}` : ""}
            </button>
            <div className="notion-view-switch hidden sm:inline-flex" role="group" aria-label="切换视图">
              <button type="button" aria-pressed={viewMode === "gallery"} onClick={() => setViewMode("gallery")}>
                画廊
              </button>
              <button type="button" aria-pressed={viewMode === "list"} onClick={() => setViewMode("list")}>
                列表
              </button>
            </div>
          </div>
        </div>

        <div id="board-filters" hidden={!showFilters} className="campus-panel mb-4 p-4">
          <div className="grid grid-cols-2 items-end gap-2.5 sm:grid-cols-[1.2fr_1fr_1fr_auto_auto]">
            <div className="col-span-2 flex min-w-0 flex-col gap-1 sm:col-span-1">
              <label htmlFor="board-query" className="text-xs font-medium text-campus-muted">关键词</label>
              <input
                id="board-query"
                type="search"
                className="campus-control w-full"
                placeholder="物品名或地点"
                maxLength={160}
                value={draft.q ?? ""}
                onChange={(event) => setDraft({ ...draft, q: event.target.value })}
              />
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <label htmlFor="board-location" className="text-xs font-medium text-campus-muted">区域</label>
              <select id="board-location" className="campus-control w-full" value={draft.location ?? ""}
                onChange={(event) => setDraft({
                  ...draft, campusPlaceId: undefined, location: CAMPUS_LOCATIONS.find((location) => location === event.target.value),
                })}>
                <option value="">全部区域</option>
                {CAMPUS_LOCATIONS.map((location) => <option key={location}>{location}</option>)}
              </select>
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <label htmlFor="board-category" className="text-xs font-medium text-campus-muted">类别</label>
              <select id="board-category" className="campus-control w-full" value={draft.category ?? ""}
                onChange={(event) => setDraft({
                  ...draft, category: ITEM_CATEGORIES.find((category) => category === event.target.value),
                })}>
                <option value="">全部类别</option>
                {ITEM_CATEGORIES.map((category) => <option key={category}>{category}</option>)}
              </select>
            </div>
            <div className="flex min-w-0 flex-col gap-1 sm:hidden">
              <label htmlFor="board-status" className="text-xs font-medium text-campus-muted">状态</label>
              <select id="board-status" className="campus-control w-full" value={draft.status ?? ""}
                onChange={(event) => setDraft({
                  ...draft, status: ITEM_STATUSES.find((status) => status === event.target.value),
                })}>
                <option value="">全部状态</option>
                {ITEM_STATUSES.map((status) => <option value={status} key={status}>{itemStatusLabels[status]}</option>)}
              </select>
            </div>
            <button type="button" className="campus-button campus-button--secondary min-h-10" onClick={clearAll}>重置</button>
            <button type="button" className="campus-button col-span-2 min-h-10 sm:col-auto" onClick={() => {
              runSearch({ ...draft, type: query.type, q: draft.q?.trim() || undefined });
              setShowFilters(false);
              filterButton.current?.focus();
            }}>确定</button>
          </div>
        </div>

        {(query.q || query.location || query.category || query.campusPlaceId || query.status) && (
          <div className="mb-3 flex flex-wrap items-center gap-1.5" aria-label="已启用筛选">
            {query.status === "open" && (
              <button type="button" className="active-filter-pill" onClick={() => {
                setDraft({ ...draft, status: undefined });
                runSearch({ ...query, status: undefined });
              }}>待处理（待认领 / 待找回） ×</button>
            )}
            {query.q && (
              <button type="button" className="active-filter-pill" onClick={() => {
                setDraft({ ...draft, q: undefined });
                runSearch({ ...query, q: undefined });
              }}>{query.q} ×</button>
            )}
            {query.campusPlaceId && (
              <button type="button" className="active-filter-pill" onClick={() => {
                setDraft({ ...draft, campusPlaceId: undefined });
                runSearch({ ...query, campusPlaceId: undefined });
              }}>{campusPlace(query.campusPlaceId)?.label} ×</button>
            )}
            {query.location && (
              <button type="button" className="active-filter-pill" onClick={() => {
                setDraft({ ...draft, location: undefined });
                runSearch({ ...query, location: undefined });
              }}>{query.location} ×</button>
            )}
            {query.category && (
              <button type="button" className="active-filter-pill" onClick={() => {
                setDraft({ ...draft, category: undefined });
                runSearch({ ...query, category: undefined });
              }}>{query.category} ×</button>
            )}
            {query.status && query.status !== "open" && (
              <button type="button" className="active-filter-pill" onClick={() => {
                setDraft({ ...draft, status: undefined });
                runSearch({ ...query, status: undefined });
              }}>{itemStatusLabels[query.status]} ×</button>
            )}
            <button type="button" className="px-1 text-xs font-medium text-campus-muted hover:text-campus-brand"
              onClick={clearAll}>清除</button>
          </div>
        )}

        <div aria-busy={!current}>
          {!current && (
            <div className="space-y-3">
              {slowLoading && (
                <div role="status" className="campus-panel flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs text-campus-muted">
                  <span>网络稍慢，正在继续加载广场列表…</span>
                  <button type="button" className="font-semibold text-campus-brand hover:underline" onClick={() => runSearch({ ...query })}>
                    立即重试
                  </button>
                </div>
              )}
              <LoadingCardGrid count={6} />
            </div>
          )}
          {error && <ErrorBanner message={error} onRetry={() => runSearch({ ...query })} retryLabel="重新加载" />}
          {data && (
            data.items.length > 0
              ? viewMode === "list"
                ? <ul className="item-row-list" aria-label="物品列表">
                    {data.items.map((item) => <li key={item.id}><ItemRow item={item} /></li>)}
                  </ul>
                : <ul className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3" aria-label="物品列表">
                    {data.items.map((item) => <li key={item.id}><ItemCard item={item} /></li>)}
                  </ul>
              : <EmptyState
                  title={`暂无符合条件的${query.type ? itemTypeLabels[query.type] : "物品"}`}
                  hint="放宽筛选或交给小智持续留意"
                  actions={
                    <>
                      <button type="button" className="campus-button" onClick={clearAll}>查看全部</button>
                      <Link href="/agent" className="campus-button ai-button">✦ 交给小智</Link>
                      <Link href={query.type === "found" ? "/publish?type=found" : "/publish?type=lost"} className="campus-button campus-button--secondary">
                        去发布
                      </Link>
                    </>
                  }
                />
          )}
        </div>
      </section>
    </main>
  );
}
