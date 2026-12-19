import Image from "next/image";
import Link from "next/link";
import { itemHref } from "@/lib/api-client";
import { formatItemLocation, type ItemStatus, type PostType, type PublicItem } from "@/types/api";

export const itemTypeLabels: Record<PostType, string> = { found: "失物招领", lost: "寻物启事" };
export const itemStatusLabels: Record<ItemStatus, string> = {
  open: "待认领", verifying: "核验中", resolved: "已找回",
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

export function ItemCard({ item, match }: {
  item: PublicItem;
  match?: { score: number; reason: string };
}) {
  return (
    <article className="item-card campus-panel relative flex h-full min-w-0 flex-col gap-2.5 p-4 sm:p-5">
      {item.imageUrl && (
        <Image
          unoptimized
          src={item.imageUrl}
          alt={item.title}
          width={480}
          height={270}
          className="aspect-video w-full rounded-xl object-cover"
        />
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-medium text-campus-brand">{itemTypeLabels[item.type]}</span>
        <ItemStatusBadge status={item.status} />
      </div>
      <h3 className="flex min-w-0 items-center justify-between gap-3 text-lg font-bold leading-snug">
        <Link href={itemHref(item.id)} className="item-card-link min-w-0 wrap-break-word focus-visible:underline">{item.title}</Link>
        <span className="item-card-chevron" aria-hidden="true" />
      </h3>
      {(match || item.description !== item.title) && (
        <p className="line-clamp-2 text-sm leading-relaxed text-campus-muted">{match?.reason ?? item.description}</p>
      )}
      {match && <p className="text-sm font-semibold text-campus-brand">匹配度 {match.score}%</p>}
      <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-campus-line pt-3 text-xs text-campus-muted">
        <span className="wrap-break-word">{formatItemLocation(item)}</span>
        <time dateTime={item.occurredAt}>{formatCampusDate(item.occurredAt)}</time>
        <span>{item.category}</span>
        {item.isDemo && <span className="ml-auto">模拟记录</span>}
      </div>
    </article>
  );
}
