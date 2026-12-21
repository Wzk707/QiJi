import Link from "next/link";
import { itemHref } from "@/lib/api-client";
import { formatItemLocation, type ItemStatus, type PostType, type PublicItem } from "@/types/api";
import { ItemThumb } from "./item-thumb";

export const itemTypeLabels: Record<PostType, string> = { found: "失物招领", lost: "寻物启事" };
export const itemStatusLabels: Record<ItemStatus, string> = {
  open: "待认领", verifying: "核验中", claimed: "已认领", resolved: "已找回",
};

export function itemStatusLabel(status: ItemStatus, type?: PostType): string {
  if (status === "open" && type === "lost") return "待找回";
  return itemStatusLabels[status];
}

const campusDate = new Intl.DateTimeFormat("zh-CN", {
  month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Shanghai",
});

export function formatCampusDate(value: string): string {
  return campusDate.format(new Date(value));
}

export function ItemStatusBadge({ status, type }: { status: ItemStatus; type?: PostType }) {
  return <span className="status-tag" data-status={status}>{itemStatusLabel(status, type)}</span>;
}

export function ItemCard({ item }: { item: PublicItem }) {
  const closed = item.status === "claimed" || item.status === "resolved";
  return (
    <article
      data-closed={closed}
      className="item-card campus-panel relative flex h-full min-w-0 flex-col justify-between gap-3.5 p-4.5 sm:p-5"
    >
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold" data-type={item.type}>
          <span
            aria-hidden="true"
            className={`size-1.5 rounded-full ${item.type === "found" ? "bg-campus-brand" : "bg-amber-600"}`}
          />
          <span className={item.type === "found" ? "text-campus-brand" : "text-amber-700"}>
            {item.type === "found" ? "失物招领" : "寻物启事"}
          </span>
          <span className="text-campus-muted/70">·</span>
          <span className="font-medium text-campus-muted">{item.category}</span>
        </span>
        <span className="status-tag status-tag--compact" data-status={item.status}>
          {itemStatusLabel(item.status, item.type)}
        </span>
      </div>

      <div className="flex items-start gap-3.5">
        <div className="min-w-0 flex-1 space-y-1.5">
          <h3 className="text-[16px] font-bold leading-snug tracking-tight text-campus-ink">
            <Link href={itemHref(item.id)} className="item-card-link line-clamp-2 wrap-break-word">
              {item.title}
            </Link>
          </h3>
          {item.description !== item.title && (
            <p className="line-clamp-2 text-[13px] leading-relaxed text-campus-muted">
              {item.description}
            </p>
          )}
        </div>
        <ItemThumb src={item.imageUrl} alt={item.title} category={item.category} size="card" />
      </div>

      <footer className="flex items-center justify-between gap-2 border-t border-campus-line/80 pt-2.5 text-xs text-campus-muted">
        <span className="min-w-0 truncate">
          {formatItemLocation(item)} · <time dateTime={item.occurredAt}>{formatCampusDate(item.occurredAt)}</time>
        </span>
        {item.type === "found" && item.canVerify && !closed && (
          <span className="shrink-0 rounded-full bg-campus-ai-soft px-2 py-0.5 text-[11px] font-semibold text-campus-ai">
            ✦ AI 核验
          </span>
        )}
      </footer>
    </article>
  );
}

export function ItemRow({ item }: { item: PublicItem }) {
  const closed = item.status === "claimed" || item.status === "resolved";
  return (
    <article data-closed={closed} className="item-row">
      <ItemThumb src={item.imageUrl} alt={item.title} category={item.category} size="match" />
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="type-pill" data-type={item.type}>
            {item.type === "found" ? "招领" : "寻物"}
          </span>
          <h3 className="min-w-0 truncate text-sm font-bold text-campus-ink sm:text-[15px]">
            <Link href={itemHref(item.id)} className="item-card-link hover:text-campus-brand">
              {item.title}
            </Link>
          </h3>
          {item.type === "found" && item.canVerify && !closed && (
            <span className="hidden rounded-full bg-campus-ai-soft px-2 py-0.5 text-[11px] font-semibold text-campus-ai sm:inline-flex">
              ✦ AI 核验
            </span>
          )}
        </div>
        <p className="truncate text-xs text-campus-muted">
          {formatItemLocation(item)} · {item.category} · <time dateTime={item.occurredAt}>{formatCampusDate(item.occurredAt)}</time>
        </p>
      </div>
      <div className="shrink-0">
        <span className="status-tag status-tag--compact" data-status={item.status}>
          {itemStatusLabel(item.status, item.type)}
        </span>
      </div>
    </article>
  );
}
