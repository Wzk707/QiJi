import Link from "next/link";

export default function NotFound() {
  return (
    <main id="campus-content" tabIndex={-1} className="campus-width py-14 sm:py-20">
      <div className="campus-panel mx-auto max-w-md space-y-4 p-7 text-center">
        <span className="mx-auto inline-grid size-12 place-items-center rounded-2xl bg-campus-soft text-lg font-extrabold text-campus-brand">
          404
        </span>
        <h1 className="text-xl font-bold">页面不存在或已下架</h1>
        <p className="text-sm text-campus-muted">
          这条失物记录可能已被发布者下架，或访问链接有误。
        </p>
        <div className="flex flex-wrap justify-center gap-2.5 pt-2">
          <Link href="/" className="campus-button">返回物品广场</Link>
          <Link href="/agent" className="campus-button ai-button">✦ 问问小智</Link>
        </div>
      </div>
    </main>
  );
}
