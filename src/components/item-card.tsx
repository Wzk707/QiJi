import Link from "next/link";
import { itemHref } from "@/lib/api-client";
import { formatItemLocation, type ItemStatus, type PostType, type PublicItem } from "@/types/api";
import { ItemThumb } from "./item-thumb";

export const itemTypeLabels: Record<PostType, string> = { found: "无主车辆", lost: "寻车" };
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

export function ItemRow({ item }: { item: PublicItem }) {
  const closed = item.status === "claimed" || item.status === "resolved";
  return (
    <article data-closed={closed} className="item-row">
      <ItemThumb src={item.imageUrl} alt={item.title} category={item.category} size="row" />
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-1">
        <div className="flex items-center justify-between gap-2">
          <h3 className="min-w-0 truncate text-[15px] font-semibold leading-snug text-campus-ink">
            <Link href={itemHref(item.id)} className="item-card-link hover:text-campus-brand">
              {item.title}
            </Link>
          </h3>
          <span className="type-text shrink-0" data-type={item.type}>
            {item.status === "open" ? (item.type === "found" ? "无主车" : "寻车") : itemStatusLabel(item.status, item.type)}
          </span>
        </div>
        {item.description !== item.title && (
          <p className="truncate text-xs text-campus-muted">
            {item.description}
          </p>
        )}
        <div className="mt-0.5 flex items-center justify-between gap-2 text-[11.5px] text-campus-muted">
          <span className="min-w-0 truncate">{formatItemLocation(item)}</span>
          <time dateTime={item.occurredAt} className="shrink-0 whitespace-nowrap tabular-nums">
            {formatCampusDate(item.occurredAt)}
          </time>
        </div>
      </div>
    </article>
  );
}

export function ItemCard({ item }: { item: PublicItem }) {
  return <ItemRow item={item} />;
}
