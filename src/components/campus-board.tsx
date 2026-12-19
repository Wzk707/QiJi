"use client";

import { useEffect, useState, type FormEvent } from "react";
import { campusApi, getErrorMessage, itemsQueryString } from "@/lib/api-client";
import {
  CAMPUS_LOCATIONS, ITEM_CATEGORIES, ITEM_STATUSES, type ItemListResponse, type ItemsQuery,
} from "@/types/api";
import { ItemCard, itemStatusLabels, itemTypeLabels } from "./item-card";

const boardTypes: Array<{ type: ItemsQuery["type"]; label: string }> = [
  { type: undefined, label: "全部" },
  { type: "found", label: itemTypeLabels.found },
  { type: "lost", label: itemTypeLabels.lost },
];

type BoardResult = { query: ItemsQuery; data: ItemListResponse } | { query: ItemsQuery; error: string };

export function CampusBoard({ initialQuery }: { initialQuery: ItemsQuery }) {
  const [query, setQuery] = useState(initialQuery);
  const [draft, setDraft] = useState(initialQuery);
  const [result, setResult] = useState<BoardResult>();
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
    runSearch({ ...draft, type: query.type, q: draft.q?.trim() || undefined });
  }

  function clearSearch() {
    setDraft({});
    runSearch({});
  }

  return (
    <main id="campus-content" tabIndex={-1}>
      <section className="board-intro border-b border-campus-line">
        <div className="campus-width py-9 sm:py-14">
          <h1 className="mb-7 text-3xl font-bold tracking-tight sm:mb-9 sm:text-5xl">校园失物招领</h1>
          <search>
            <form method="get" onSubmit={submit} aria-label="搜索物品" className="campus-panel p-4 sm:p-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <label htmlFor="board-query" className="text-sm font-semibold">关键词或一句话</label>
                  <input
                    id="board-query"
                    name="q"
                    type="search"
                    className="campus-control w-full"
                    placeholder="例如：昨天在图书馆丢的黑色伞"
                    maxLength={160}
                    value={draft.q ?? ""}
                    onChange={(event) => setDraft({ ...draft, q: event.target.value })}
                  />
                </div>
                <button className="campus-button" type="submit">搜索物品</button>
              </div>
              <div className="mt-4 grid grid-cols-2 items-end gap-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
                <div className="flex min-w-0 flex-col gap-1.5">
                  <label htmlFor="board-location" className="text-sm font-medium">地点</label>
                  <select id="board-location" name="location" className="campus-control w-full" value={draft.location ?? ""}
                    onChange={(event) => setDraft({
                      ...draft, location: CAMPUS_LOCATIONS.find((location) => location === event.target.value),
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
              </div>
            </form>
          </search>
        </div>
      </section>

      <section className="campus-width py-8 sm:py-10" aria-labelledby="board-items-heading">
        <div className="mb-5 flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="board-items-heading" className="text-2xl font-semibold">物品广场</h2>
          <p role="status" className="text-sm text-campus-muted">
            {data ? `共 ${data.total} 条记录` : current ? "" : "正在加载物品…"}
          </p>
        </div>
        <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="发布类型">
          {boardTypes.map(({ type, label }) => (
            <button
              type="button"
              key={label}
              aria-pressed={query.type === type}
              onClick={() => { if (query.type !== type) runSearch({ ...query, type }); }}
              className={`campus-button ${query.type === type ? "" : "campus-button--secondary"}`}
            >
              {label}
            </button>
          ))}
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
              ? <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="物品列表">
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
