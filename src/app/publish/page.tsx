import Link from "next/link";
import { PublishItem } from "@/components/publish-item";
import { CAMPUS_LOCATIONS, CAMPUS_PLACES, ITEM_CATEGORIES, POST_TYPES, campusPlace } from "@/types/api";

export const metadata = { title: "发布物品 · 智寻校园" };

type PublishSearchParams = {
  task?: string;
  type?: string;
  title?: string;
  description?: string;
  color?: string;
  place?: string;
  location?: string;
  category?: string;
  occurredAt?: string;
};

export default async function PublishPage({ searchParams }: { searchParams: Promise<PublishSearchParams> }) {
  const params = await searchParams;
  const isTask = params.task === "lost";
  const initialType = isTask ? "lost" : POST_TYPES.find((value) => value === params.type);

  if (!isTask && !initialType) {
    return (
      <main id="campus-content" tabIndex={-1} className="campus-width py-5 sm:py-9">
        <div className="mb-5 space-y-1.5 sm:mb-7">
          <p className="text-xs font-semibold tracking-wide text-campus-brand">发布物品</p>
          <h1 className="app-page-title">你是丢了东西，还是捡到了东西？</h1>
          <p className="text-sm text-campus-muted">先选择发布类型，再进入对应的发布界面。</p>
        </div>
        <div className="grid gap-3.5 sm:grid-cols-2 sm:gap-4">
          <Link href="/publish?type=lost"
            className="campus-panel flex min-h-44 flex-col gap-3 p-5 transition hover:-translate-y-0.5 hover:border-campus-brand sm:p-6">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-campus-soft text-lg font-black text-campus-brand" aria-hidden="true">
              寻
            </span>
            <span className="grid gap-1">
              <span className="text-xl font-extrabold tracking-tight text-campus-ink">我丢了东西</span>
              <span className="text-sm leading-relaxed text-campus-muted">发布寻物启事，填写物品特征，AI 帮你匹配可能捡到的人。</span>
            </span>
            <span className="mt-auto pt-1 text-sm font-bold text-campus-brand">发布寻物启事 →</span>
          </Link>
          <Link href="/publish?type=found"
            className="campus-panel flex min-h-44 flex-col gap-3 p-5 transition hover:-translate-y-0.5 hover:border-campus-ai sm:p-6">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-campus-ai-soft text-lg font-black text-campus-ai" aria-hidden="true">
              拾
            </span>
            <span className="grid gap-1">
              <span className="text-xl font-extrabold tracking-tight text-campus-ink">我捡到了东西</span>
              <span className="text-sm leading-relaxed text-campus-muted">发布失物招领，填写公开特征和核验线索，AI 帮你匹配失主。</span>
            </span>
            <span className="mt-auto pt-1 text-sm font-bold text-campus-ai">发布失物招领 →</span>
          </Link>
        </div>
        <div className="mt-5 sm:mt-6">
          <Link href="/" className="text-xs font-semibold text-campus-muted hover:text-campus-brand">← 返回物品广场</Link>
        </div>
      </main>
    );
  }

  const initialTitle = typeof params.title === "string" ? params.title.trim().slice(0, 90) : "";
  const description = typeof params.description === "string" ? params.description.trim().slice(0, 1000) : "";
  const initialColor = typeof params.color === "string" ? params.color.trim().slice(0, 30) : "";
  const place = campusPlace(params.place)
    ?? (typeof params.place === "string"
      ? CAMPUS_PLACES.find((item) => params.place!.includes(item.label.split("（")[0]))
        ?? (params.place.includes("图书馆") ? campusPlace("library") : undefined)
      : undefined);
  const initialLocation = place?.location
    ?? CAMPUS_LOCATIONS.find((value) => value === params.location)
    ?? (typeof params.place === "string"
      ? CAMPUS_LOCATIONS.find((value) => value !== "其他" && params.place!.includes(value))
      : undefined);
  const initialCategory = ITEM_CATEGORIES.find((value) => value === params.category);
  const initialOccurredAt = typeof params.occurredAt === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(params.occurredAt.trim())
    ? params.occurredAt.trim()
    : "";

  return (
    <PublishItem
      key={JSON.stringify([isTask, initialType, initialTitle, description, initialColor, place?.id, initialLocation, initialCategory, initialOccurredAt])}
      task={isTask}
      initialType={initialType}
      initialTitle={initialTitle}
      initialDescription={description}
      initialColor={initialColor}
      initialPlaceId={place?.id}
      initialLocation={initialLocation}
      initialCategory={initialCategory}
      initialOccurredAt={initialOccurredAt}
    />
  );
}
