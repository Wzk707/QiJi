import Image from "next/image";
import Link from "next/link";
import { itemHref } from "@/lib/api-client";
import { formatItemLocation, type ItemStatus, type PostType, type PublicItem } from "@/types/api";

export const itemTypeLabels: Record<PostType, string> = { found: "失物招领", lost: "寻物启事" };
export const itemStatusLabels: Record<ItemStatus, string> = {
  open: "待认领", verifying: "核验中", claimed: "已认领", resolved: "已找回",
};

const campusDate = new Intl.DateTimeFormat("zh-CN", {
  month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Shanghai",
});

export function formatCampusDate(value: string): string {
  return campusDate.format(new Date(value));
}

export function ItemStatusBadge({ status }: { status: ItemStatus }) {
  return <span className="status-tag" data-status={status}>{itemStatusLabels[status]}</span>;
}

export function ItemCard({ item }: { item: PublicItem }) {
  return (
    <article data-closed={item.status === "claimed" || item.status === "resolved"}
      className="item-card campus-panel relative flex h-full min-w-0 flex-col gap-3 p-4 sm:p-5">
      {item.imageUrl && (
        <Image
          unoptimized
          src={item.imageUrl}
          alt={item.title}
          width={480}
          height={270}
          className="aspect-video w-full rounded-xl border border-campus-line/70 object-cover"
        />
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="type-pill" data-type={item.type}>{itemTypeLabels[item.type]}</span>
          {item.type === "found" && item.canVerify && (
            <span className="rounded-full bg-campus-ai-soft px-2 py-0.5 text-[11px] font-semibold text-campus-ai">✦ AI 核验</span>
          )}
        </div>
        <ItemStatusBadge status={item.status} />
      </div>
      <h3 className="flex min-w-0 items-center justify-between gap-3 text-lg font-bold leading-snug">
        <Link href={itemHref(item.id)} className="item-card-link line-clamp-2 min-w-0 wrap-break-word">{item.title}</Link>
        <span className="item-card-chevron" aria-hidden="true" />
      </h3>
      {item.description !== item.title && (
        <p className="line-clamp-2 text-sm leading-relaxed text-campus-muted">{item.description}</p>
      )}
      {item.tags.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="物品特征">
          {item.tags.slice(0, 3).map((tag) => (
            <li key={tag} className="rounded-md bg-campus-bg px-2 py-0.5 text-xs font-medium text-campus-muted">
              #{tag}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-campus-line pt-3 text-xs text-campus-muted">
        <span className="inline-flex items-center gap-1 font-medium text-campus-ink/80 wrap-break-word">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 21s-6-5.6-6-10a6 6 0 1 1 12 0c0 4.4-6 10-6 10Z" /><circle cx="12" cy="11" r="2.2" />
          </svg>
          {formatItemLocation(item)}
        </span>
        <time dateTime={item.occurredAt}>{formatCampusDate(item.occurredAt)}</time>
        {item.isDemo && <span className="ml-auto rounded bg-campus-bg px-1.5 py-0.5 text-[11px]">模拟</span>}
      </div>
    </article>
  );
}
