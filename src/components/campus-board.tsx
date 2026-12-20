"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { campusApi, getErrorMessage, itemsQueryString } from "@/lib/api-client";
import {
  CAMPUS_LOCATIONS, ITEM_CATEGORIES, ITEM_STATUSES, type CampusPlaceId, type ItemListResponse, type ItemsQuery,
} from "@/types/api";
import { MatchSearch } from "./match-search";
import { ItemCard, itemStatusLabels, itemTypeLabels } from "./item-card";

const boardTypes: Array<{ type: ItemsQuery["type"]; label: string }> = [
  { type: undefined, label: "全部" },
  { type: "found", label: itemTypeLabels.found },
  { type: "lost", label: itemTypeLabels.lost },
];

const hotLandmarks: Array<{ id?: CampusPlaceId; label: string }> = [
  { id: undefined, label: "全部地标" },
  { id: "library", label: "李文正图书馆" },
  { id: "weizhuang-dining", label: "渭庄食堂" },
  { id: "hongwen", label: "弘文楼（中六）" },
  { id: "central-field", label: "渭庄大操场" },
  { id: "linlu-dorm", label: "林庐宿舍区" },
  { id: "east-dining", label: "东区食堂" },
  { id: "engineering", label: "机电楼" },
  { id: "service-center", label: "校园服务中心" },
];

type BoardResult = { query: ItemsQuery; data: ItemListResponse } | { query: ItemsQuery; error: string };

export function CampusBoard({ initialQuery }: { initialQuery: ItemsQuery }) {
  const [query, setQuery] = useState(initialQuery);
  const [draft, setDraft] = useState(initialQuery);
  const [result, setResult] = useState<BoardResult>();
  const [showFilters, setShowFilters] = useState(false);
  const filterButton = useRef<HTMLButtonElement>(null);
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

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    search();
  }

  function search() {
    runSearch({ ...draft, type: query.type, q: draft.q?.trim() || undefined });
  }

  function clearSearch() {
    setDraft({});
    runSearch({});
  }

  return (
    <main id="campus-content" className="campus-board" tabIndex={-1}>
      <section className="campus-width pt-4 sm:pt-7" aria-labelledby="board-heading">
          <div className="board-hero">
            <div className="max-w-xl space-y-3.5">
              <span className="hero-badge">莆田学院</span>
              <h1 id="board-heading">智寻校园，让失物更快回家</h1>
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <Link href="/agent" className="campus-button ai-button">
                  <span aria-hidden="true">✦</span>
                  问问小智帮找
                </Link>
                <Link href="/publish" className="hero-glass-btn">
                  发布招领 / 寻物 →
                </Link>
              </div>
            </div>
            <div className="board-hero-photo">
              <Image src="/images/campus-found.webp" fill sizes="(max-width: 1184px) calc(100vw - 2rem), 74rem" preload alt="" />
            </div>
          </div>
          <MatchSearch />
          <search>
            <form method="get" onSubmit={submit} aria-label="搜索物品" className="campus-panel mt-3 p-2.5 sm:mt-4 sm:p-4">
              <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-1.5 sm:gap-2.5">
                <div className="board-search">
                  <label htmlFor="board-query" className="sr-only">关键词或一句话</label>
                  <span className="search-mark" aria-hidden="true">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="11" cy="11" r="7.5" /><path d="m20 20-3.8-3.8" />
                    </svg>
                  </span>
                  <input
                    id="board-query"
                    name="q"
                    type="search"
                    className="campus-control w-full"
                    placeholder="物品、地点或特征"
                    maxLength={160}
                    enterKeyHint="search"
                    value={draft.q ?? ""}
                    onChange={(event) => setDraft({ ...draft, q: event.target.value })}
                  />
                </div>
                <button className="campus-button board-search-submit" type="submit" aria-label="搜索物品">搜索</button>
                <button className="filter-switch" type="button" ref={filterButton}
                  aria-controls="board-filters" aria-expanded={showFilters}
                  onClick={() => setShowFilters((open) => !open)}>
                  筛选{filterCount > 0 ? ` · ${filterCount}` : ""}
                </button>
              </div>
              <div id="board-filters" hidden={!showFilters} className="mt-3 border-t border-campus-line pt-3">
              <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[1fr_1fr_1fr_auto_auto]">
                <div className="flex min-w-0 flex-col gap-1.5">
                  <label htmlFor="board-location" className="text-sm font-medium">地点</label>
                  <select id="board-location" name="location" className="campus-control w-full" value={draft.location ?? ""}
                    onChange={(event) => setDraft({
                      ...draft, campusPlaceId: undefined, location: CAMPUS_LOCATIONS.find((location) => location === event.target.value),
                    })}>
                    <option value="">全部地点</option>
                    {CAMPUS_LOCATIONS.map((location) => <option key={location}>{location}</option>)}
                  </select>
                </div>
                <div className="flex min-w-0 flex-col gap-1.5">
                  <label htmlFor="board-category" className="text-sm font-medium">类别</label>
                  <select id="board-category" name="category" className="campus-control w-full" value={draft.category ?? ""}
                    onChange={(event) => setDraft({
                      ...draft, category: ITEM_CATEGORIES.find((category) => category === event.target.value),
                    })}>
                    <option value="">全部类别</option>
                    {ITEM_CATEGORIES.map((category) => <option key={category}>{category}</option>)}
                  </select>
                </div>
                <div className="flex min-w-0 flex-col gap-1.5">
                  <label htmlFor="board-status" className="text-sm font-medium">状态</label>
                  <select id="board-status" name="status" className="campus-control w-full" value={draft.status ?? ""}
                    onChange={(event) => setDraft({
                      ...draft, status: ITEM_STATUSES.find((status) => status === event.target.value),
                    })}>
                    <option value="">全部状态</option>
                    {ITEM_STATUSES.map((status) => <option value={status} key={status}>{itemStatusLabels[status]}</option>)}
                  </select>
                </div>
                <button type="button" className="campus-button campus-button--secondary" onClick={clearSearch}>
                  清除筛选
                </button>
                <button type="button" className="campus-button col-span-2 sm:col-auto" onClick={() => {
                  search();
                  setShowFilters(false);
                  filterButton.current?.focus();
                }}>应用筛选</button>
              </div>
              </div>
            </form>
          </search>
      </section>

      <section className="campus-width py-5 sm:py-8" aria-labelledby="board-items-heading">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="board-items-heading" className="text-xl font-bold sm:text-2xl">物品广场</h2>
          <p role="status" className="text-sm text-campus-muted">
            {data ? `共 ${data.total} 条记录` : current ? "" : "正在加载物品…"}
          </p>
        </div>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <div className="board-segments w-full sm:max-w-sm" role="group" aria-label="发布类型">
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
        <div aria-busy={!current}>
          {error && (
            <div className="campus-panel space-y-3 p-6">
              <p role="alert">{error}</p>
              <button type="button" className="campus-button" onClick={() => runSearch({ ...query })}>重新加载</button>
            </div>
          )}
          {data && (
            data.items.length > 0
              ? <ul className="grid gap-2.5 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3" aria-label="物品列表">
                  {data.items.map((item) => <li key={item.id}><ItemCard item={item} /></li>)}
                </ul>
              : <div className="campus-panel space-y-3 p-6">
                  <p>没有找到符合条件的物品。</p>
                  <button type="button" className="campus-button campus-button--secondary" onClick={clearSearch}>查看全部</button>
                </div>
          )}
        </div>
      </section>
    </main>
  );
}
