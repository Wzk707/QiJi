import type { ReactNode } from "react";

export function SectionHeader({
  id,
  title,
  count,
  badge,
  action,
}: {
  id?: string;
  title: string;
  count?: number | string;
  badge?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id={id} className="text-base font-bold tracking-tight text-campus-ink sm:text-lg">
          {title}
        </h2>
        {count !== undefined && (
          <span className="rounded-full bg-campus-bg px-2 py-0.5 text-xs font-semibold text-campus-muted tabular-nums">
            {count}
          </span>
        )}
        {badge}
      </div>
      {action}
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
  retryLabel = "重试",
}: {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <div className="campus-panel flex flex-wrap items-center justify-between gap-3 border-red-200/80 bg-red-50/40 p-4 sm:p-5" role="alert">
      <p className="text-sm font-medium text-red-800">{message}</p>
      {onRetry && (
        <button type="button" className="campus-button campus-button--secondary min-h-9 px-3.5 text-xs" onClick={onRetry}>
          {retryLabel}
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  hint,
  actions,
}: {
  title: string;
  hint?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="campus-panel space-y-3 p-7 text-center sm:p-9">
      <div className="space-y-1">
        <p className="text-sm font-bold text-campus-ink sm:text-base">{title}</p>
        {hint && <p className="text-xs text-campus-muted">{hint}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center justify-center gap-2 pt-1">{actions}</div>}
    </div>
  );
}

export function LoadingCardGrid({ count = 6 }: { count?: number }) {
  return (
    <ul className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
      {Array.from({ length: count }, (_, idx) => (
        <li key={idx} className="campus-panel overflow-hidden">
          <div className="campus-skeleton h-32 w-full rounded-none" />
          <div className="space-y-2.5 p-4">
            <div className="campus-skeleton h-4 w-3/4" />
            <div className="campus-skeleton h-3.5 w-1/2" />
          </div>
        </li>
      ))}
    </ul>
  );
}
