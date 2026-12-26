"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { campusApi, getErrorMessage, itemsQueryString } from "@/lib/api-client";
import { preparePhoto, supportedPhotos } from "@/lib/item-photo";
import {
  CAMPUS_LOCATIONS, CAMPUS_PLACES, CAMPUS_ZONES, ITEM_CATEGORIES, ITEM_STATUSES, campusPlace,
  type CampusZone, type CampusPlaceId, type DiscoveryMatch, type ItemListResponse, type ItemsQuery, type PostType,
} from "@/types/api";
import { ItemRow, itemStatusLabels, itemTypeLabels } from "./item-card";
import { MatchCards, MatchScan, scanDuration } from "./match-results";
import { EmptyState, ErrorBanner } from "./ui/primitives";
import { useCampusZonePrompt } from "./use-campus-zone-prompt";

const boardTabs: Array<{ key: "all" | "lost" | "found" | "resolved"; label: string }> = [
  { key: "all", label: "全部" },
  { key: "lost", label: "寻车" },
  { key: "found", label: "无主车辆" },
  { key: "resolved", label: "已找回" },
];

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
  const [zone, setZone] = useState<CampusZone | "">(campusPlace(initialQuery.campusPlaceId)?.zone ?? "");
  const { zoneRef, prompt, showPrompt, clearPrompt } = useCampusZonePrompt();
  const [result, setResult] = useState<BoardResult | undefined>(
    initialData ? { query: initialQuery, data: initialData } : undefined,
  );
  const [slowLoading, setSlowLoading] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const filterButton = useRef<HTMLButtonElement>(null);
  const skipFirstFetch = useRef(Boolean(initialData));
  const skipQueryRef = useRef<ItemsQuery | undefined>(undefined);

  const [searchText, setSearchText] = useState(initialQuery.q ?? "");
  const [aiFile, setAiFile] = useState<File>();
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiFallbackNote, setAiFallbackNote] = useState("");
  const [aiResults, setAiResults] = useState<DiscoveryMatch[]>();
  const [aiTargetType, setAiTargetType] = useState<PostType>("found");
  const searchInput = useRef<HTMLInputElement>(null);
  const aiPhoto = useRef<HTMLInputElement>(null);

  const filterCount = [query.location, query.category, query.status && query.status !== "open" ? query.status : undefined].filter(Boolean).length;
  const current = result?.query === query ? result : undefined;
  const rawData = current && "data" in current ? current.data : undefined;
  const zoneItems = zone ? rawData?.items.filter(item => campusPlace(item.campusPlaceId)?.zone === zone) : undefined;
  const data = zoneItems ? { items: zoneItems, total: zoneItems.length } : rawData;
  const error = current && "error" in current ? current.error : undefined;

  useEffect(() => {
    if (skipFirstFetch.current) {
      skipFirstFetch.current = false;
      return;
    }
    if (skipQueryRef.current === query) {
      skipQueryRef.current = undefined;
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
    clearPrompt();
    setZone("");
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
      setAiTargetType(res.targetType ?? "found");
    } catch (e) {
      if (trimmed) {
        try {
          const nextQuery: ItemsQuery = { ...query, q: trimmed };
          const fallback = await campusApi.items(nextQuery);
          setDraft((prev) => ({ ...prev, q: trimmed }));
          setResult({ query: nextQuery, data: fallback });
          window.history.replaceState(null, "", `/${itemsQueryString(nextQuery)}`);
          skipQueryRef.current = nextQuery;
          setQuery(nextQuery);
          setAiFallbackNote(`已切换为关键词检索（找到 ${fallback.total} 条）。`);
          return;
        } catch {
          // Fall through to show error if keyword fallback also fails.
        }
      }
      setAiError(e instanceof Error ? e.message : "检索失败，请重试。");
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
      {/* Deep Maritime Navy Top Search Band */}
      <section className="navy-band pt-1 pb-4" aria-label="车辆搜索">
        <div className="campus-width space-y-2.5">
          <h1 className="sr-only">骑迹校园车辆广场</h1>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] font-medium text-sky-100/85">
            <span>文字/拍照跨模态匹配</span>
            <span aria-hidden="true" className="text-sky-300/60">·</span>
            <span>小智持续留意</span>
            <span aria-hidden="true" className="text-sky-300/60">·</span>
            <span>防冒领车核验</span>
          </p>
          <form onSubmit={(e) => { void submitAi(e); }}>
            <fieldset disabled={aiBusy} className="min-w-0">
              <div className="navy-search-bar">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#64748b" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">
                  <circle cx="11" cy="11" r="7.5" /><path d="m20 20-3.8-3.8" />
                </svg>
                <input
                  ref={searchInput}
                  type="search"
                  aria-label="输入车辆品牌、颜色、停放点，或拍照搜索"
                  maxLength={1000}
                  value={searchText}
                  onChange={e => setSearchText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.nativeEvent.isComposing || e.keyCode === 229)) {
                      e.preventDefault();
                    }
                  }}
                  placeholder="搜品牌、颜色、车型或停放点，支持拍照搜车"
                />
                <label className="finder-photo-icon" title="上传照片搜索">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5h2l1.4-1.8h4.2L15.5 5h2A2.5 2.5 0 0 1 20 7.5v10a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5v-10Z" /><circle cx="12" cy="12.5" r="3" />
                  </svg>
                  <span className="sr-only">上传照片搜索</span>
                  <input ref={aiPhoto} type="file" className="sr-only" accept={supportedPhotos.join(",")}
                    onChange={e => setAiFile(e.target.files?.[0])} />
                </label>
                <button className="navy-search-submit" type="submit">
                  搜索
                </button>
              </div>
            </fieldset>
          </form>

          {aiFile && (
            <div className="flex items-center gap-2 text-xs text-blue-100">
              <span className="truncate rounded-md bg-white/15 px-2.5 py-1 font-medium">
                已选照片：{aiFile.name}
              </span>
              <button type="button" className="font-semibold text-white/80 hover:text-white"
                onClick={() => { setAiFile(undefined); if (aiPhoto.current) aiPhoto.current.value = ""; }}>移除</button>
            </div>
          )}
        </div>
      </section>

      {/* Clean White Filter Toolbar */}
      <div className="border-b border-campus-line bg-white">
        <div className="campus-width flex flex-wrap items-center justify-between gap-1.5 py-2">
          <div className="flex items-center gap-2.5">
            <div className="clean-tabs" role="group" aria-label="车辆动态筛选">
              {boardTabs.map(({ key, label }) => {
                const active =
                  key === "resolved"
                    ? query.status === "resolved" && !query.type
                    : key === "all"
                      ? !query.type && query.status !== "resolved"
                      : query.type === key && query.status !== "resolved";
                return (
                  <button
                    type="button"
                    key={key}
                    aria-pressed={active}
                    onClick={() => {
                      const next: ItemsQuery =
                        key === "resolved"
                          ? { ...query, type: undefined, status: "resolved" }
                          : key === "all"
                            ? { ...query, type: undefined, status: query.status === "resolved" ? undefined : query.status }
                            : { ...query, type: key, status: query.status === "resolved" ? undefined : query.status };
                      setDraft(next);
                      runSearch(next);
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <span role="status" className="hidden text-xs font-medium text-campus-muted tabular-nums sm:inline">
              {data ? `共 ${data.total} 条` : ""}
            </span>
          </div>

          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <label className="sr-only" htmlFor="quick-zone-select">选择校区</label>
            <select ref={zoneRef} id="quick-zone-select" data-active={Boolean(zone) || undefined} className={`filter-select ${prompt ? "ring-2 ring-campus-brand ring-offset-2" : ""}`}
              value={zone} onChange={event => {
                clearPrompt();
                setZone(CAMPUS_ZONES.find(value => value === event.target.value) ?? "");
                const next = { ...query, campusPlaceId: undefined, location: undefined };
                setDraft(next);
                runSearch(next);
              }}>
              <option value="">全部校区</option>
              {CAMPUS_ZONES.map(value => <option key={value}>{value}</option>)}
            </select>
            <label className="sr-only" htmlFor="quick-place-select">选择停放点</label>
            {zone ? <select
              id="quick-place-select"
              aria-label="按校园停放点筛选"
              data-active={Boolean(query.campusPlaceId) || undefined}
              className="filter-select min-w-0 max-w-[8.5rem] truncate sm:max-w-[11.5rem]"
              value={query.campusPlaceId ?? ""}
              onChange={(event) => {
                const placeId = (event.target.value || undefined) as CampusPlaceId | undefined;
                const next: ItemsQuery = { ...query, campusPlaceId: placeId, location: undefined };
                setDraft({ ...draft, campusPlaceId: placeId, location: undefined });
                runSearch(next);
              }}
            >
              <option value="">全部停放点</option>
              {CAMPUS_PLACES.filter(place => place.zone === zone).map((place) => (
                <option key={place.id} value={place.id}>{place.label}</option>
              ))}
            </select> : (
              <button id="quick-place-select" type="button" onClick={showPrompt} className="filter-select shrink-0">
                全部停放点
                <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg>
              </button>
            )}
            {prompt && <div className="role-toast" role="status">请先选择校区</div>}
            <button
              type="button"
              className="clean-pill"
              aria-pressed={query.status === "open"}
              onClick={() => {
                const nextStatus: ItemsQuery["status"] = query.status === "open" ? undefined : "open";
                setDraft((prev) => ({ ...prev, status: nextStatus }));
                runSearch({ ...query, status: nextStatus });
              }}
            >
              待处理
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
          </div>
        </div>
      </div>

      {/* Main Content on Cool Mist */}
      <section className="campus-width space-y-3 pt-3.5 pb-10 sm:pt-5 sm:pb-14" aria-labelledby="board-items-heading">
        <h2 id="board-items-heading" className="sr-only">校园车辆广场列表</h2>

        {aiBusy && <div className="campus-panel px-4 py-3"><MatchScan /></div>}
        {aiFallbackNote && (
          <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900">
            {aiFallbackNote}
          </p>
        )}
        {aiError && <p role="alert" className="rounded-lg bg-red-50 px-3.5 py-2 text-sm text-red-800">{aiError}</p>}

        {aiResults && (
          <div className="campus-panel space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p role="status" className="text-sm font-semibold text-campus-ink">
                {aiResults.length
                  ? `找到 ${aiResults.length} 条相近${aiTargetType === "lost" ? "寻车记录" : "无主车辆"}`
                  : `暂未找到相近${aiTargetType === "lost" ? "寻车记录" : "无主车辆"}`}
              </p>
              <button type="button" className="text-xs font-semibold text-campus-muted hover:text-campus-ink"
                onClick={() => setAiResults(undefined)}>收起</button>
            </div>
            <MatchCards matches={aiResults} />
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Link className="campus-button min-h-9 px-3.5 text-xs"
                href={{
                  pathname: "/agent",
                  query: searchText.trim()
                    ? { q: searchText.trim(), intent: aiTargetType === "lost" ? "found" : "lost" }
                    : { intent: aiTargetType === "lost" ? "found" : "lost" },
                }}>
                交给小智持续留意
              </Link>
              <Link className="campus-button campus-button--secondary min-h-9 px-3.5 text-xs"
                href={aiTargetType === "lost"
                  ? { pathname: "/publish", query: { type: "found", description: searchText.trim(), ...(searchText.trim().length <= 16 ? { title: searchText.trim() } : {}) } }
                  : { pathname: "/publish", query: { type: "lost", description: searchText.trim(), ...(searchText.trim().length <= 16 ? { title: searchText.trim() } : {}) } }}>
                {aiTargetType === "lost" ? "上报无主车辆" : "发布寻车"}
              </Link>
            </div>
          </div>
        )}

        <div id="board-filters" hidden={!showFilters} className="campus-panel p-4">
          <div className="grid grid-cols-2 items-end gap-2.5 sm:grid-cols-[1.2fr_1fr_1fr_auto_auto]">
            <div className="col-span-2 flex min-w-0 flex-col gap-1 sm:col-span-1">
              <label htmlFor="board-query" className="text-xs font-medium text-campus-muted">关键词</label>
              <input
                id="board-query"
                type="search"
                className="campus-control w-full"
                placeholder="品牌、颜色或停放点"
                maxLength={160}
                value={draft.q ?? ""}
                onChange={(event) => setDraft({ ...draft, q: event.target.value })}
              />
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <label htmlFor="board-location" className="text-xs font-medium text-campus-muted">停放区域</label>
              <select id="board-location" className="campus-control w-full" value={draft.location ?? ""}
                onChange={(event) => setDraft({
                  ...draft, campusPlaceId: undefined, location: CAMPUS_LOCATIONS.find((location) => location === event.target.value),
                })}>
                <option value="">全部区域</option>
                {CAMPUS_LOCATIONS.map((location) => <option key={location}>{location}</option>)}
              </select>
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <label htmlFor="board-category" className="text-xs font-medium text-campus-muted">车辆类型</label>
              <select id="board-category" className="campus-control w-full" value={draft.category ?? ""}
                onChange={(event) => setDraft({
                  ...draft, category: ITEM_CATEGORIES.find((category) => category === event.target.value),
                })}>
                <option value="">全部车型</option>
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

        {(zone || query.q || query.location || query.category || query.campusPlaceId || query.status) && (
          <div className="flex flex-wrap items-center gap-1.5" aria-label="已启用筛选">
            {query.status === "open" && (
              <button type="button" className="active-filter-pill" onClick={() => {
                setDraft({ ...draft, status: undefined });
                runSearch({ ...query, status: undefined });
              }}>待处理 ×</button>
            )}
            {query.q && (
              <button type="button" className="active-filter-pill" onClick={() => {
                setDraft({ ...draft, q: undefined });
                runSearch({ ...query, q: undefined });
              }}>{query.q} ×</button>
            )}
            {zone && (
              <button type="button" className="active-filter-pill" onClick={() => {
                setZone("");
                setDraft({ ...draft, campusPlaceId: undefined });
                runSearch({ ...query, campusPlaceId: undefined });
              }}>{zone} ×</button>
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
            <div className="space-y-2.5">
              {slowLoading && (
                <div role="status" className="campus-panel flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs text-campus-muted">
                  <span>网络稍慢，正在继续加载列表…</span>
                  <button type="button" className="font-semibold text-campus-brand hover:underline" onClick={() => runSearch({ ...query })}>
                    立即重试
                  </button>
                </div>
              )}
              <div className="item-row-list">
                {[0, 1, 2, 3, 4].map((idx) => (
                  <div key={idx} className="item-row" aria-hidden="true">
                    <div className="campus-skeleton size-[4.6rem] shrink-0 rounded-lg" />
                    <div className="flex-1 space-y-2">
                      <div className="campus-skeleton h-4 w-2/5" />
                      <div className="campus-skeleton h-3 w-4/5" />
                      <div className="campus-skeleton h-3 w-1/2" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          {error && <ErrorBanner message={error} onRetry={() => runSearch({ ...query })} retryLabel="重新加载" />}
          {data && (
            data.items.length > 0
              ? (
                <div className="space-y-2.5">
                  {aiResults && (
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <h3 className="text-xs font-semibold text-campus-muted">最新校园车辆动态</h3>
                      <span className="text-xs text-campus-muted tabular-nums">共 {data.total} 条</span>
                    </div>
                  )}
                  <ul className="item-row-list item-row-list--grid" aria-label="车辆列表">
                    {data.items.map((item) => <li key={item.id}><ItemRow item={item} /></li>)}
                  </ul>
                </div>
              )
              : (
                <EmptyState
                  title={`暂无符合条件的${query.type ? itemTypeLabels[query.type] : "车辆"}`}
                  hint="放宽筛选或交给小智持续留意"
                  actions={
                    <>
                      <button type="button" className="campus-button" onClick={clearAll}>查看全部</button>
                      <Link href="/agent" className="campus-button campus-button--primary-blue">交给小智</Link>
                      <Link href={query.type === "found" ? "/publish?type=found" : "/publish?type=lost"} className="campus-button campus-button--secondary">
                        去发布
                      </Link>
                    </>
                  }
                />
              )
          )}
        </div>
      </section>
    </main>
  );
}
