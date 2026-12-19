"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { campusApi, getErrorMessage, itemHref } from "@/lib/api-client";
import {
  ITEM_CATEGORIES, type CampusLocation, type CampusPlaceId, type CreateItemInput, type ItemCategory, type PostType,
} from "@/types/api";
import { CampusLocationFields } from "./campus-location-fields";
import { useDemoRole } from "./demo-shell";

export function PublishItem() {
  const router = useRouter();
  const role = useDemoRole();
  const [type, setType] = useState<PostType>(role === "finder" ? "found" : "lost");
  const [location, setLocation] = useState<CampusLocation | "">("");
  const [placeId, setPlaceId] = useState<CampusPlaceId>();
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<ItemCategory | "">("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState("");
  const [tags, setTags] = useState("");
  const [notice, setNotice] = useState("");
  const [hint, setHint] = useState("");
  const [aiError, setAiError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"ai" | "publish">();
  const inFlight = useRef(false);

  async function run(kind: NonNullable<typeof busy>, action: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(kind);
    const setProblem = kind === "publish" ? setError : setAiError;
    setProblem("");
    try {
      await action();
    } catch (err) {
      setProblem(getErrorMessage(err));
    } finally {
      inFlight.current = false;
      setBusy(undefined);
    }
  }

  function analyze() {
    if (!description.trim()) {
      setAiError("请先填写物品描述，再用 AI 帮你填表。");
      return;
    }
    setNotice("");
    void run("ai", async () => {
      const result = await campusApi.analyzeImage({ description: description.trim() });
      if (!title.trim() && !["待辨认物品", "待补充名称的物品"].includes(result.title)) setTitle(result.title);
      if (!category) setCategory(result.category);
      if (!color.trim()) setColor(result.color);
      if (!tags.trim()) setTags(result.tags.join("、"));
      setHint(result.suggestedSecretHint);
      setNotice(result.usedMock
        ? "已根据描述生成本地草稿，请核对名称和特征。"
        : "AI 草稿已生成，请核对名称和特征。");
    });
  }

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!location || !category || !title.trim()) {
      setError("请填写物品名称，并选择物品类别和地点。");
      return;
    }
    const form = new FormData(event.currentTarget);
    const text = (key: string) => String(form.get(key) ?? "").trim() || undefined;
    const occurred = text("occurredAt");
    const occurredDate = occurred ? new Date(occurred) : undefined;
    if (occurredDate && !Number.isFinite(occurredDate.getTime())) {
      setError("请检查遗失或拾到时间。");
      return;
    }
    const parsedTags = tags.split(/[、，,；;]/u).map((tag) => tag.trim()).filter(Boolean);
    if (parsedTags.length > 8 || parsedTags.some((tag) => tag.length > 30)) {
      setError("最多填写 8 个标签，每个标签限 30 字。");
      return;
    }
    const input: CreateItemInput = {
      type, title: title.trim(), description: description.trim() || title.trim(),
      category, color: color.trim(), tags: parsedTags, location, campusPlaceId: placeId,
      locationDetail: text("locationDetail"),
      occurredAt: occurredDate?.toISOString(),
      secretHint: text("secretHint"), contactInfo: text("contactInfo"),
    };
    void run("publish", async () => {
      const { item } = await campusApi.publish(input);
      router.replace(itemHref(item.id));
    });
  }

  return (
    <main id="campus-content" tabIndex={-1} className="campus-width py-5 sm:py-8">
      <h1 className="app-page-title mb-5">发布物品</h1>
      <form method="post" onSubmit={(event) => { void publish(event); }}>
        <fieldset disabled={Boolean(busy)} className="min-w-0">
          <legend className="sr-only">物品发布表单</legend>
          <div className="grid items-start gap-4 sm:gap-5 lg:grid-cols-2">
            <section className="campus-panel min-w-0 space-y-4 p-4 sm:p-6" aria-labelledby="publish-description-title">
              <h2 id="publish-description-title" className="text-xl font-semibold">物品信息</h2>
              <fieldset className="grid grid-cols-2 gap-2">
                <legend className="mb-1.5 text-sm font-semibold">发布类型</legend>
                <label className="publish-type">
                  <input type="radio" name="type" value="lost" checked={type === "lost"} onChange={() => setType("lost")} />
                  我丢了物品
                </label>
                <label className="publish-type">
                  <input type="radio" name="type" value="found" checked={type === "found"} onChange={() => setType("found")} />
                  我捡到物品
                </label>
              </fieldset>

              <label className="grid gap-1.5 text-sm font-semibold">
                物品描述
                <textarea className="campus-control" name="description" value={description} maxLength={1000} rows={3}
                  onChange={(event) => setDescription(event.target.value)} placeholder="例如：一个白色蓝牙耳机，带充电盒" />
              </label>
              <div className="flex flex-wrap items-center gap-3 border-b border-campus-line pb-4">
                <button type="button" className="campus-button campus-button--secondary" onClick={analyze}>
                  {busy === "ai" ? "生成中…" : "AI 帮我填"}
                </button>
                <p role="status" className="min-w-0 flex-1 basis-48 text-sm text-campus-muted empty:hidden">{notice}</p>
                {aiError && <p role="alert" className="text-sm text-red-800">{aiError}</p>}
              </div>
              <label className="grid gap-1.5 text-sm font-semibold">
                物品名称
                <input className="campus-control" name="title" required maxLength={90} value={title}
                  onChange={(event) => setTitle(event.target.value)} />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="grid min-w-0 gap-1.5">
                  <label htmlFor="publish-category" className="text-sm font-semibold">物品类别</label>
                  <select id="publish-category" className="campus-control w-full" name="category" required value={category}
                    onChange={(event) => setCategory(ITEM_CATEGORIES.find((value) => value === event.target.value) ?? "")}>
                    <option value="" disabled>请选择</option>
                    {ITEM_CATEGORIES.map((value) => <option key={value}>{value}</option>)}
                  </select>
                </div>
                <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
                  颜色
                  <input className="campus-control w-full" name="color" maxLength={30} value={color}
                    onChange={(event) => setColor(event.target.value)} />
                </label>
              </div>
              <label className="grid gap-1.5 text-sm font-semibold">
                标签
                <input className="campus-control" name="tags" maxLength={256} value={tags}
                  onChange={(event) => setTags(event.target.value)} placeholder="用顿号或逗号分隔" />
              </label>
            </section>
            <div className="min-w-0 space-y-4">
              <CampusLocationFields location={location} placeId={placeId} onLocation={(next, id) => {
                setLocation(next);
                setPlaceId(id);
              }} />
              {type === "found" && (
                <section className="campus-panel space-y-3 p-4 sm:p-6" aria-labelledby="publish-handoff-title">
                  <h2 id="publish-handoff-title" className="text-xl font-semibold">认领设置</h2>
                  <label className="grid gap-1.5 text-sm font-semibold">
                    未公开的核验线索
                    <textarea name="secretHint" className="campus-control" maxLength={400} rows={2}
                      placeholder="例如：内侧的标记和所在部位" />
                  </label>
                  {hint && <p className="text-sm text-campus-muted">{hint}</p>}
                  <label className="grid gap-1.5 text-sm font-semibold">
                    交接地点
                    <input className="campus-control" name="contactInfo" maxLength={160}
                      placeholder="例如：双方约定的校内公共地点" />
                  </label>
                </section>
              )}
              <p role="alert" className="text-sm text-red-800 empty:hidden">{error}</p>
              <button className="campus-button w-full" disabled={Boolean(busy)} type="submit">
                {busy === "publish" ? "发布中…" : "发布物品"}
              </button>
            </div>
          </div>
        </fieldset>
      </form>
    </main>
  );
}
