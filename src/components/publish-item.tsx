"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { campusApi, getErrorMessage, itemHref } from "@/lib/api-client";
import {
  ITEM_CATEGORIES, type CampusLocation, type CampusPlaceId, type CreateItemInput, type ItemCategory, type PostType,
} from "@/types/api";
import { CampusMapPicker } from "./campus-map-picker";
import { useDemoRole } from "./demo-shell";

const supportedPhotos = ["image/jpeg", "image/png", "image/webp", "image/gif"];

async function preparePhoto(file: File): Promise<string> {
  if (!supportedPhotos.includes(file.type)) throw new Error("请选择 JPG、PNG、WebP 或 GIF 图片。");
  if (file.size > 20 * 1024 * 1024) throw new Error("图片超过 20 MB，请换一张较小的照片。");

  const url = URL.createObjectURL(file);
  try {
    const photo = new window.Image();
    photo.src = url;
    await photo.decode();
    const scale = Math.min(1, 1600 / Math.max(photo.naturalWidth, photo.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(photo.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(photo.naturalHeight * scale));
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("当前浏览器无法处理这张照片。");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(photo, 0, 0, canvas.width, canvas.height);
    let data = canvas.toDataURL("image/jpeg", 0.84);
    if (data.length > 3_000_000) data = canvas.toDataURL("image/jpeg", 0.64);
    if (!data.startsWith("data:image/jpeg;base64,") || data.length > 3_000_000) {
      throw new Error("图片处理失败，请换一张较小的照片。");
    }
    return data;
  } finally {
    URL.revokeObjectURL(url);
  }
}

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
  const [photo, setPhoto] = useState<string>();
  const [notice, setNotice] = useState("");
  const [hint, setHint] = useState("");
  const [photoError, setPhotoError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"photo" | "ai" | "publish">();
  const inFlight = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);

  async function run(kind: NonNullable<typeof busy>, action: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(kind);
    const setProblem = kind === "publish" ? setError : setPhotoError;
    setProblem("");
    try {
      await action();
    } catch (err) {
      setProblem(kind === "photo" && err instanceof Error
        ? (err instanceof DOMException ? "图片无法打开，请换一张照片。" : err.message)
        : getErrorMessage(err));
    } finally {
      inFlight.current = false;
      setBusy(undefined);
    }
  }

  function upload(file?: File) {
    if (!file) return;
    setPhoto(undefined);
    setNotice("");
    void run("photo", async () => {
      try {
        setPhoto(await preparePhoto(file));
        setNotice("照片已就绪，发布后将在物品详情中显示。");
      } catch (err) {
        if (fileInput.current) fileInput.current.value = "";
        throw err;
      }
    });
  }

  function analyze() {
    if (!photo && !description.trim()) {
      setPhotoError("请先选择照片，或填写一段物品描述。");
      return;
    }
    setNotice("");
    void run("ai", async () => {
      const result = await campusApi.analyzeImage({ imageBase64: photo, description: description.trim() });
      if (!title.trim() && !["待辨认物品", "待补充名称的物品"].includes(result.title)) setTitle(result.title);
      if (!category) setCategory(result.category);
      if (!color.trim()) setColor(result.color);
      if (!tags.trim()) setTags(result.tags.join("、"));
      setHint(result.suggestedSecretHint);
      setNotice(result.usedMock
        ? "已生成本地草稿，请补充照片中未识别的内容。"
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
      locationDetail: text("locationDetail"), imageUrl: photo,
      occurredAt: occurredDate?.toISOString(),
      secretHint: text("secretHint"), contactInfo: text("contactInfo"),
    };
    void run("publish", async () => {
      const { item } = await campusApi.publish(input);
      router.replace(itemHref(item.id));
    });
  }

  return (
    <main id="campus-content" tabIndex={-1} className="campus-width py-7 sm:py-10">
      <h1 className="mb-5 text-3xl font-bold tracking-tight sm:text-4xl">发布物品</h1>
      <form method="post" onSubmit={(event) => { void publish(event); }}>
        <fieldset disabled={Boolean(busy)} className="min-w-0">
          <legend className="sr-only">物品发布表单</legend>
          <div className="grid items-start gap-5 lg:grid-cols-[0.9fr_1.1fr]">
            <div className="grid gap-4">
              <section className="campus-panel space-y-4 p-4 sm:p-6" aria-labelledby="publish-description-title">
                <h2 id="publish-description-title" className="text-xl font-semibold">物品信息</h2>
                <fieldset className="flex flex-wrap gap-x-5 gap-y-2">
                  <legend className="mb-1.5 text-sm font-semibold">发布类型</legend>
                  <label className="flex min-h-10 items-center gap-2">
                    <input type="radio" name="type" value="lost" checked={type === "lost"} onChange={() => setType("lost")} />
                    我丢了物品
                  </label>
                  <label className="flex min-h-10 items-center gap-2">
                    <input type="radio" name="type" value="found" checked={type === "found"} onChange={() => setType("found")} />
                    我捡到物品
                  </label>
                </fieldset>

                <div className="grid gap-1.5">
                  <label htmlFor="publish-photo" className="text-sm font-semibold">物品照片（可选）</label>
                  <input id="publish-photo" name="photo" type="file" ref={fileInput} accept={supportedPhotos.join(",")}
                    className="campus-control w-full file:mr-3 file:rounded file:border-0 file:bg-campus-bg file:px-2 file:py-1"
                    onChange={(event) => upload(event.target.files?.[0])} />
                  <p className="text-sm text-campus-muted">照片会公开展示，请遮住卡号、姓名和联系方式。</p>
                </div>
                {photo && (
                  <div className="flex flex-wrap items-end gap-3">
                    <Image unoptimized src={photo} width={320} height={220} alt="待发布物品的照片预览"
                      className="h-36 w-48 max-w-full rounded-lg border border-campus-line bg-campus-bg object-contain" />
                    <button type="button" className="campus-button campus-button--secondary" onClick={() => {
                      setPhoto(undefined);
                      setNotice("");
                      setPhotoError("");
                      if (fileInput.current) fileInput.current.value = "";
                    }}>移除照片</button>
                  </div>
                )}
                <label className="grid gap-1.5 text-sm font-semibold">
                  物品描述（可选）
                  <textarea className="campus-control" name="description" value={description} maxLength={1000} rows={3}
                    onChange={(event) => setDescription(event.target.value)} placeholder="例如：一个白色蓝牙耳机，带充电盒" />
                </label>
                <button type="button" className="campus-button campus-button--secondary" onClick={analyze}>
                  {busy === "ai" ? "识别中…" : "AI 帮我填"}
                </button>
                <p role="status" className="text-sm text-campus-muted">{busy === "photo" ? "正在处理照片…" : notice}</p>
                {photoError && <p role="alert" className="text-sm text-red-800">{photoError}</p>}

                <label className="grid gap-1.5 text-sm font-semibold">
                  物品名称
                  <input className="campus-control" name="title" required maxLength={90} value={title}
                    onChange={(event) => setTitle(event.target.value)} />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <div className="grid min-w-0 gap-1.5">
                    <label htmlFor="publish-category" className="text-sm font-semibold">物品类别</label>
                    <select id="publish-category" className="campus-control w-full" name="category" required value={category}
                      onChange={(event) => setCategory(ITEM_CATEGORIES.find((value) => value === event.target.value) ?? "")}>
                      <option value="" disabled>请选择</option>
                      {ITEM_CATEGORIES.map((value) => <option key={value}>{value}</option>)}
                    </select>
                  </div>
                  <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
                    颜色（可选）
                    <input className="campus-control w-full" name="color" maxLength={30} value={color}
                      onChange={(event) => setColor(event.target.value)} />
                  </label>
                </div>
                <label className="grid gap-1.5 text-sm font-semibold">
                  标签（可选）
                  <input className="campus-control" name="tags" maxLength={256} value={tags}
                    onChange={(event) => setTags(event.target.value)} placeholder="用顿号或逗号分隔" />
                </label>
              </section>
              {type === "found" && (
                <section className="campus-panel space-y-3 p-4 sm:p-6" aria-labelledby="publish-handoff-title">
                  <h2 id="publish-handoff-title" className="text-xl font-semibold">认领设置</h2>
                  <label className="grid gap-1.5 text-sm font-semibold">
                    未公开的核验线索（可选）
                    <textarea name="secretHint" className="campus-control" maxLength={400} rows={2}
                      placeholder="例如：内侧的标记和所在部位" />
                  </label>
                  {hint && <p className="text-sm text-campus-muted">{hint}</p>}
                  <label className="grid gap-1.5 text-sm font-semibold">
                    交接地点（可选）
                    <input className="campus-control" name="contactInfo" maxLength={160}
                      placeholder="例如：双方约定的校内公共地点" />
                  </label>
                </section>
              )}
            </div>
            <div className="min-w-0 space-y-4">
              <CampusMapPicker location={location} placeId={placeId} onLocation={(next, id) => {
                setLocation(next);
                setPlaceId(id);
              }} />
              <label className="campus-panel grid gap-1.5 p-4 text-sm font-semibold">
                遗失或拾到时间（可选）
                <input className="campus-control" type="datetime-local" name="occurredAt" />
              </label>
            </div>
          </div>
        </fieldset>
        <div className="mt-4 space-y-3">
          <p role="alert" className="text-sm text-red-800">{error}</p>
          <button className="campus-button" disabled={Boolean(busy)} type="submit">
            {busy === "publish" ? "发布中…" : "发布物品"}
          </button>
        </div>
      </form>
    </main>
  );
}
