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
    <article
      data-closed={item.status === "claimed" || item.status === "resolved"}
      className="item-card campus-panel relative flex h-full min-w-0 flex-col justify-between gap-3 p-4"
    >
      <div className="flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="type-pill" data-type={item.type}>{itemTypeLabels[item.type]}</span>
          {item.type === "found" && item.canVerify && (
            <span className="text-[11px] font-semibold text-campus-ai">✦ AI 核验</span>
          )}
        </div>
        <ItemStatusBadge status={item.status} />
      </div>

      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <h3 className="text-base font-bold leading-snug text-campus-ink">
            <Link href={itemHref(item.id)} className="item-card-link line-clamp-2 wrap-break-word">
              {item.title}
            </Link>
          </h3>
          {item.description !== item.title && (
            <p className="line-clamp-2 text-xs leading-relaxed text-campus-muted sm:text-sm">
              {item.description}
            </p>
          )}
        </div>
        {item.imageUrl && (
          <Image
            unoptimized
            src={item.imageUrl}
            alt={item.title}
            width={76}
            height={76}
            className="size-[4.5rem] shrink-0 rounded-xl border border-campus-line/80 object-cover"
          />
        )}
      </div>

      <div className="flex items-center justify-between gap-2 text-xs text-campus-muted">
        <span className="min-w-0 truncate font-medium text-campus-ink/75">{formatItemLocation(item)}</span>
        <time className="shrink-0" dateTime={item.occurredAt}>{formatCampusDate(item.occurredAt)}</time>
      </div>
    </article>
  );
}
