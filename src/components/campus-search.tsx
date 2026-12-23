"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { campusApi } from "@/lib/api-client";
import { preparePhoto, supportedPhotos } from "@/lib/item-photo";
import { takePendingSearchPhoto } from "@/lib/search-transfer";
import type { DiscoveryMatch, ItemListResponse, PostType } from "@/types/api";
import { ItemCard } from "./item-card";
import { MatchCards, MatchScan, scanDuration } from "./match-results";
import { EmptyState, ErrorBanner } from "./ui/primitives";

interface CampusSearchProps {
  initialQuery: string;
}

type SearchImage = { file: File } | { dataUrl: string; name: string };

export function CampusSearch({ initialQuery }: CampusSearchProps) {
  const [text, setText] = useState(initialQuery);
  const [photo, setPhoto] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fallbackNote, setFallbackNote] = useState("");
  const [matches, setMatches] = useState<DiscoveryMatch[]>();
  const [keywordItems, setKeywordItems] = useState<ItemListResponse>();
  const [local, setLocal] = useState(false);
  const [targetType, setTargetType] = useState<PostType>("found");
  const [searchedText, setSearchedText] = useState("");
  const [searchedPhotoName, setSearchedPhotoName] = useState("");
  const [hasSearched, setHasSearched] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const started = useRef(false);

  async function runSearch(queryText: string, imageSource?: SearchImage) {
    if (busy) return;
    const trimmed = queryText.trim();
    setError("");
    setFallbackNote("");
    setMatches(undefined);
    setKeywordItems(undefined);
    setSearchedText(trimmed);
    setSearchedPhotoName(imageSource ? ("file" in imageSource ? imageSource.file.name : imageSource.name) : "");
    setHasSearched(true);
    if (!trimmed && !imageSource) {
      searchInput.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const match = async () => {
        const image = imageSource
          ? "dataUrl" in imageSource
            ? imageSource.dataUrl
            : await preparePhoto(imageSource.file)
          : undefined;
        return campusApi.searchMatches({ description: trimmed, imageBase64: image });
      };
      const [res] = await Promise.all([match(), scanDuration()]);
      setMatches(res.matches);
      setLocal(res.usedMock);
      setTargetType(res.targetType ?? "found");
    } catch (e) {
      if (trimmed) {
        try {
          const fallback = await campusApi.items({ q: trimmed });
          setKeywordItems(fallback);
          setFallbackNote(`AI 匹配暂不可用，已自动切换为关键词检索（找到 ${fallback.total} 条）。`);
          return;
        } catch {
          // Fall through to show error if keyword fallback also fails.
        }
      }
      setError(e instanceof Error ? e.message : "匹配失败，请重试。");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const pending = takePendingSearchPhoto();
    const query = initialQuery.trim();
    if (query || pending) {
      window.setTimeout(() => {
        void runSearch(query, pending ? { dataUrl: pending.dataUrl, name: pending.name } : undefined);
      }, 0);
    }
    // Only run the landing query once per search page visit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = text.trim();
    if (!trimmed && !photo) {
      searchInput.current?.focus();
      return;
    }
    const params = new URLSearchParams();
    if (trimmed) params.set("q", trimmed);
    window.history.replaceState(null, "", `/search${params.size ? `?${params}` : ""}`);
    await runSearch(trimmed, photo ? { file: photo } : undefined);
  }

  function retry() {
    void runSearch(searchedText || text, photo ? { file: photo } : undefined);
  }

  const actionQuery = searchedText || text.trim();
  const isLostResults = targetType === "lost";
  const resultLabel = isLostResults ? "寻物启事" : "失物招领";

  return (
    <main id="campus-content" tabIndex={-1} className="campus-width space-y-3 pt-3 pb-10 sm:pt-6 sm:pb-14">
      <div className="flex items-center justify-between gap-2">
        <Link href="/" className="text-xs font-semibold text-campus-muted hover:text-campus-brand">
          ← 返回物品广场
        </Link>
        <span className="text-xs font-medium text-campus-muted">搜索结果</span>
      </div>
      <h1 className="sr-only">智寻校园搜索</h1>

      <form onSubmit={(event) => { void submit(event); }} className="spot-search-wrap">
        <fieldset disabled={busy} className="min-w-0">
          <div className="spot-search">
            <label className="finder-photo-icon" title="上传照片以图搜图">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="5" width="18" height="14" rx="2.5" /><circle cx="9" cy="10" r="1.5" /><path d="m21 15-4.5-4.5L9 18" />
              </svg>
              <span className="sr-only">上传照片以图搜图</span>
              <input ref={photoInput} type="file" className="sr-only" accept={supportedPhotos.join(",")}
                onChange={(event) => { setPhoto(event.target.files?.[0]); setError(""); }} />
            </label>
            <input
              ref={searchInput}
              type="search"
              aria-label="搜失物、发照片，或描述捡到的物品"
              maxLength={1000}
              value={text}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.nativeEvent.isComposing || event.keyCode === 229)) {
                  event.preventDefault();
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

      {photo && (
        <div className="flex items-center gap-2 px-1 text-xs">
          <span className="truncate rounded-full bg-campus-ai-soft px-2.5 py-1 font-medium text-campus-ai">
            已选照片：{photo.name}
          </span>
          <button type="button" className="font-semibold text-campus-muted hover:text-red-700"
            onClick={() => { setPhoto(undefined); if (photoInput.current) photoInput.current.value = ""; }}>移除</button>
        </div>
      )}

      {busy && (
        <div className="campus-panel p-4 sm:p-5">
          <MatchScan />
        </div>
      )}

      {fallbackNote && (
        <p role="status" className="rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs font-medium text-amber-900">
          {fallbackNote}
        </p>
      )}

      {error && <ErrorBanner message={error} onRetry={retry} retryLabel="重新搜索" />}

      {!busy && matches && (
        <section className="campus-panel space-y-3 p-4 sm:p-5" aria-label="搜索结果">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p role="status" className="text-sm font-semibold text-campus-ink">
              {matches.length
                ? `✦ 找到 ${matches.length} 条可能匹配的${resultLabel}`
                : `暂未找到相近的${resultLabel}`}
              <span className="ml-2 text-xs font-normal text-campus-muted">
                {local ? "关键词匹配" : "AI 智能匹配"}
              </span>
            </p>
            {(searchedText || searchedPhotoName) && (
              <span className="max-w-full truncate rounded-full bg-campus-bg px-2.5 py-1 text-xs text-campus-muted">
                {searchedText ? `搜索：${searchedText}` : `以图搜图：${searchedPhotoName}`}
              </span>
            )}
          </div>
          {matches.length > 0 ? (
            <MatchCards matches={matches} />
          ) : (
            <p className="rounded-xl bg-campus-bg px-3.5 py-3 text-xs leading-relaxed text-campus-muted">
              暂时没有找到相近记录。可以换个更具体的描述，或交给小智持续监控，有新发布时会自动提醒。
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Link className="campus-button ai-button min-h-9 px-3.5 text-xs"
              href={{
                pathname: "/agent",
                query: actionQuery
                  ? { q: actionQuery, intent: isLostResults ? "found" : "lost" }
                  : { intent: isLostResults ? "found" : "lost" },
              }}>
              ✦ 交给小智持续监控 →
            </Link>
            <Link className="campus-button campus-button--secondary min-h-9 px-3.5 text-xs"
              href={isLostResults
                ? { pathname: "/publish", query: { type: "found", description: actionQuery, ...(actionQuery.length <= 16 ? { title: actionQuery } : {}) } }
                : { pathname: "/publish", query: { type: "lost", description: actionQuery, ...(actionQuery.length <= 16 ? { title: actionQuery } : {}) } }}>
              {isLostResults ? "去发布失物招领" : "去发布寻物启事"}
            </Link>
          </div>
        </section>
      )}

      {!busy && keywordItems && (
        <section className="space-y-3" aria-label="关键词搜索结果">
          <p role="status" className="text-sm font-semibold text-campus-ink">
            关键词检索结果
            <span className="ml-2 text-xs font-normal text-campus-muted">共 {keywordItems.total} 条</span>
          </p>
          {keywordItems.items.length > 0 ? (
            <ul className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3" aria-label="物品列表">
              {keywordItems.items.map((item) => <li key={item.id}><ItemCard item={item} /></li>)}
            </ul>
          ) : (
            <p className="campus-panel px-3.5 py-3 text-xs leading-relaxed text-campus-muted">
              没有找到包含「{searchedText}」的物品，可以换个关键词，或返回广场按筛选查找。
            </p>
          )}
        </section>
      )}

      {!busy && !hasSearched && !error && (
        <EmptyState
          title="想找什么物品？"
          hint="输入名称或外观特征，上传照片以图搜图，或直接问小智帮你持续盯着。"
          actions={(
            <>
              <Link href="/" className="campus-button campus-button--secondary">返回物品广场</Link>
              <Link href="/agent" className="campus-button ai-button">✦ 问小智</Link>
            </>
          )}
        />
      )}

      {!busy && hasSearched && !matches && !keywordItems && !error && (
        <p className="px-1 text-xs text-campus-muted">未获取到搜索结果，请查看上方提示后重试。</p>
      )}
    </main>
  );
}
