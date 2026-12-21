"use client";

import { preparePhoto, supportedPhotos } from "@/lib/item-photo";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { campusApi, getErrorMessage, itemHref } from "@/lib/api-client";
import {
  ITEM_CATEGORIES, type CampusLocation, type CampusPlaceId, type CreateItemInput, type ItemCategory, type PostType,
} from "@/types/api";
import { CampusLocationFields } from "./campus-location-fields";
import { useDemoRole, useSwitchDemoRole } from "./demo-shell";

interface PublishItemProps {
  task?: boolean;
  initialType?: PostType;
  initialTitle?: string;
  initialDescription?: string;
  initialColor?: string;
  initialPlaceId?: CampusPlaceId;
  initialLocation?: CampusLocation;
  initialCategory?: ItemCategory;
  initialOccurredAt?: string;
}

export function PublishItem({
  task = false,
  initialType,
  initialTitle = "",
  initialDescription = "",
  initialColor = "",
  initialPlaceId,
  initialLocation,
  initialCategory,
  initialOccurredAt = "",
}: PublishItemProps) {
  const router = useRouter();
  const role = useDemoRole();
  const switchRole = useSwitchDemoRole();
  const [type, setType] = useState<PostType>(initialType ?? (!task && role === "finder" ? "found" : "lost"));
  const [location, setLocation] = useState<CampusLocation | "">(initialLocation ?? "");
  const [placeId, setPlaceId] = useState<CampusPlaceId | undefined>(initialPlaceId);
  const [title, setTitle] = useState(initialTitle);
  const [category, setCategory] = useState<ItemCategory | "">(initialCategory ?? "");
  const [description, setDescription] = useState(initialDescription);
  const [color, setColor] = useState(initialColor);
  const [locationDetail, setLocationDetail] = useState("");
  const [contactInfo, setContactInfo] = useState("");
  const [aiTags, setAiTags] = useState<string[]>([]);
  const [photo, setPhoto] = useState<string>();
  const [secretHintValue, setSecretHintValue] = useState("");
  const [privatePlaceValue, setPrivatePlaceValue] = useState("");
  const [privateTimeValue, setPrivateTimeValue] = useState("");
  const [notice, setNotice] = useState("");
  const [hint, setHint] = useState("");
  const [photoError, setPhotoError] = useState("");
  const [error, setError] = useState("");
  const [showContact, setShowContact] = useState(false);
  const [busy, setBusy] = useState<"photo" | "ai" | "publish">();
  const inFlight = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const clueCount =
    secretHintValue.split(/[；;\n]+/u).map((part) => part.trim()).filter(Boolean).slice(0, 3).length
    + (privatePlaceValue.trim() ? 1 : 0)
    + (privateTimeValue.trim() ? 1 : 0);

  const publicCorpus = `${title} ${description}`.replace(/\s+/g, "").toLowerCase();
  const leakedClues = [
    ...secretHintValue.split(/[；;\n]+/u).map((p) => p.trim()),
    privatePlaceValue.trim(),
    privateTimeValue.trim(),
  ].filter((clue) => {
    const clean = clue.replace(/\s+/g, "").toLowerCase();
    return clean.length >= 2 && publicCorpus.includes(clean);
  });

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

  function switchPostType(next: PostType) {
    setType(next);
    setError("");
    switchRole(next === "found" ? "finder" : "loser");
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("type", next);
      url.searchParams.delete("task");
      window.history.replaceState(null, "", url.pathname + url.search);
    } catch { /* ignore */ }
  }

  function analyze() {
    const textInput = description.trim() || title.trim();
    if (!photo && !textInput) {
      setPhotoError("请先上传物品照片，或填写物品名称/补充说明后再使用 AI 帮我填。");
      return;
    }
    setNotice("");
    void run("ai", async () => {
      const result = await campusApi.analyzeImage({ imageBase64: photo, description: textInput });
      if (!title.trim() && !["待辨认物品", "待补充名称的物品"].includes(result.title)) setTitle(result.title);
      if (!category) setCategory(result.category);
      if (!color.trim()) setColor(result.color);
      if (result.tags.length) setAiTags(result.tags.slice(0, 8));
      setHint(result.suggestedSecretHint);
      setNotice(result.usedMock
        ? "已生成本地草稿，请核对名称和特征。"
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
    const trimmedContact = contactInfo.trim() || undefined;
    if (type === "found" && (!trimmedContact || !/^(?:1[0-9]{10}|[A-Za-z][A-Za-z0-9_-]{5,19})$/.test(trimmedContact))) {
      setError("请填写有效的 11 位手机号或 6–20 位微信号（仅在核验通过后展示给失主）。");
      return;
    }
    const input: CreateItemInput = {
      type, title: title.trim(), description: description.trim() || title.trim(),
      category, color: color.trim(), tags: aiTags, location, campusPlaceId: placeId,
      locationDetail: locationDetail.trim() || undefined, imageUrl: photo,
      occurredAt: occurredDate?.toISOString(),
      secretHint: secretHintValue.trim() || undefined, contactInfo: type === "found" ? trimmedContact : undefined,
      privatePlace: privatePlaceValue.trim() || undefined, privateTime: privateTimeValue.trim() || undefined,
    };
    const effectiveRole = type === "found" ? "finder" : "loser";
    void run("publish", async () => {
      if (role !== effectiveRole) switchRole(effectiveRole);
      const { item } = await campusApi.publish(input, effectiveRole);
      router.replace(`${itemHref(item.id)}/matches`);
    });
  }

  return (
    <main id="campus-content" tabIndex={-1} className="campus-width py-4 sm:py-7">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="app-page-title">{type === "found" ? "发布失物招领" : "发布寻物启事"}</h1>
          <p className="mt-1 text-xs text-campus-muted sm:text-sm">
            {type === "found"
              ? "填好基础信息与核验线索，发布后立即匹配可能失主，联系方式默认隐藏。"
              : "填写物品与遗失地点，发布后立即匹配广场招领并持续提醒。"}
          </p>
        </div>
        <div className="clean-tabs" role="group" aria-label="发布类型">
          <button type="button" aria-pressed={type === "lost"} onClick={() => switchPostType("lost")}>
            我丢了物品
          </button>
          <button type="button" aria-pressed={type === "found"} onClick={() => switchPostType("found")}>
            我捡到物品
          </button>
        </div>
      </div>
      {role === "admin" && (
        <p role="status" className="mb-4 rounded-xl border border-amber-200 bg-amber-50/85 px-3.5 py-2.5 text-xs font-medium text-amber-950">
          当前为「管理员」视角，提交发布或切换发布类型时会自动切换至对应「{type === "found" ? "拾主" : "失主"}」身份，以便在「我的」中跟踪进度。
        </p>
      )}
      <form method="post" onSubmit={(event) => { void publish(event); }}>
        <fieldset disabled={busy === "publish"} className="min-w-0">
          <legend className="sr-only">物品发布表单</legend>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <section className="campus-panel min-w-0 space-y-4 p-4 sm:p-5" aria-labelledby="publish-description-title">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 id="publish-description-title" className="text-base font-bold text-campus-ink">1. 物品信息</h2>
                  <p className="mt-0.5 text-[11px] text-campus-muted">传照片或填名称后，可点右侧自动补全类别与颜色</p>
                </div>
                <button type="button" className="campus-button ai-button min-h-9 shrink-0 px-3 text-xs"
                  disabled={busy === "ai" || busy === "photo"} onClick={analyze}>
                  <span aria-hidden="true">✦</span>
                  {busy === "ai" ? "识别中…" : "AI 帮我填"}
                </button>
              </div>

              <div className="grid gap-1.5">
                <label htmlFor="publish-photo" className="photo-dropzone">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="3" y="5" width="18" height="14" rx="2.5" /><circle cx="9" cy="10" r="1.5" /><path d="m21 15-4.5-4.5L9 18" />
                  </svg>
                  <span className="text-sm font-semibold">{photo ? "更换物品照片（选填）" : "上传或拍摄照片（选填，推荐）"}</span>
                  <span className="text-[11px] text-campus-muted">支持 JPG / PNG / WebP，传图可提升 AI 匹配准确度</span>
                  <input id="publish-photo" name="photo" type="file" ref={fileInput} accept={supportedPhotos.join(",")}
                    className="sr-only"
                    onChange={(event) => upload(event.target.files?.[0])} />
                </label>
              </div>
              {photo && (
                <div className="flex flex-wrap items-end gap-3">
                  <Image unoptimized src={photo} width={320} height={220} alt="待发布物品的照片预览"
                    className="h-32 w-44 max-w-full rounded-xl border border-campus-line bg-campus-bg object-contain" />
                  <button type="button" className="campus-button campus-button--secondary min-h-9 px-3 text-xs" onClick={() => {
                    setPhoto(undefined);
                    setNotice("");
                    setPhotoError("");
                    if (fileInput.current) fileInput.current.value = "";
                  }}>移除照片</button>
                </div>
              )}
              {(busy === "photo" || notice) && <p role="status" className="text-xs text-campus-brand">{busy === "photo" ? "正在处理照片…" : notice}</p>}
              {photoError && <p role="alert" className="text-xs text-red-800">{photoError}</p>}

              <label className="grid gap-1.5 text-xs font-semibold text-campus-ink">
                <span>物品名称 <span className="text-red-700" aria-hidden="true">*</span></span>
                <input className="campus-control font-normal" name="title" required maxLength={90} value={title}
                  placeholder="如：黑色折叠伞、白色蓝牙耳机"
                  onChange={(event) => setTitle(event.target.value)} />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <div className="grid min-w-0 gap-1.5">
                  <label htmlFor="publish-category" className="text-xs font-semibold text-campus-ink">
                    物品类别 <span className="text-red-700" aria-hidden="true">*</span>
                  </label>
                  <select id="publish-category" className="campus-control w-full" name="category" required value={category}
                    onChange={(event) => setCategory(ITEM_CATEGORIES.find((value) => value === event.target.value) ?? "")}>
                    <option value="" disabled>请选择</option>
                    {ITEM_CATEGORIES.map((value) => <option key={value}>{value}</option>)}
                  </select>
                </div>
                <label className="grid min-w-0 gap-1.5 text-xs font-semibold text-campus-muted">
                  颜色（选填）
                  <input className="campus-control w-full font-normal" name="color" maxLength={30} value={color}
                    placeholder="如：黑色"
                    onChange={(event) => setColor(event.target.value)} />
                </label>
              </div>

              <label className="grid gap-1.5 text-xs font-semibold text-campus-muted">
                补充说明（选填）
                <textarea className="campus-control font-normal" name="description" value={description} maxLength={1000} rows={3}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder={type === "found" ? "外观特征或暂存说明（请勿在此透露核验用的隐藏细节）" : "外观特征、品牌或遗失经过"} />
              </label>
            </section>
            <div className="min-w-0 space-y-4">
              <CampusLocationFields
                type={type}
                initialOccurredAt={initialOccurredAt}
                location={location}
                placeId={placeId}
                locationDetail={locationDetail}
                onLocationDetail={setLocationDetail}
                onLocation={(next, id) => {
                  setLocation(next);
                  setPlaceId(id);
                }}
              />
              {type === "found" && (
                <section className="campus-panel space-y-3.5 p-4 sm:p-5" aria-labelledby="publish-handoff-title">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 id="publish-handoff-title" className="text-base font-bold text-campus-ink">3. 联系与防冒领核验</h2>
                    <span className={clueCount >= 2 ? "ai-chip" : "text-xs font-medium text-campus-muted"}>
                      {clueCount >= 2 ? "✦ AI 自动核验已就绪" : `填满 2 项开启 AI 核验（${clueCount}/2）`}
                    </span>
                  </div>
                  <div className="grid gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="publish-contact" className="text-xs font-semibold text-campus-ink">
                        私密联系方式 <span className="text-red-700" aria-hidden="true">*</span>
                      </label>
                      <button type="button" className="text-xs font-semibold text-campus-brand hover:underline"
                        onClick={() => setShowContact((visible) => !visible)}>
                        {showContact ? "隐藏号码" : "显示号码"}
                      </button>
                    </div>
                    <p id="publish-contact-hint" className="text-[11px] text-campus-muted">
                      11 位手机号或 6–20 位微信号（字母开头），核验通过前不会对外显示
                    </p>
                    <input id="publish-contact" className="campus-control" name="contactInfo"
                      type={showContact ? "text" : "password"} autoComplete="off" required maxLength={25}
                      aria-describedby="publish-contact-hint"
                      value={contactInfo}
                      onChange={(event) => setContactInfo(event.target.value)}
                      pattern="(?:1[0-9]{10}|[A-Za-z][A-Za-z0-9_\x2D]{5,19})" placeholder="请输入手机号或微信号" />
                  </div>
                  <label className="grid gap-1 text-xs font-semibold text-campus-muted">
                    <span>隐藏核验线索（选填，推荐填 2 项以上）</span>
                    <span className="text-[11px] font-normal text-campus-muted">
                      写下只有失主才知道的细节，用分号隔开；AI 将据此自动出题防冒领
                    </span>
                    <textarea name="secretHint" className="campus-control font-normal" maxLength={400} rows={2}
                      value={secretHintValue} onChange={(event) => setSecretHintValue(event.target.value)}
                      placeholder="如：伞内有红色五角星贴纸；拉链头轻微掉漆" />
                  </label>
                  {hint && <p className="text-xs text-campus-ai">✦ {hint}</p>}
                  {leakedClues.length > 0 && (
                    <p role="status" className="rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2 text-xs text-amber-950">
                      提示：「{leakedClues[0]}」已在公开标题或说明中出现，为防泄题不会用于核验，请改为未公开细节。
                    </p>
                  )}
                  <div className="grid gap-3 rounded-xl bg-campus-bg/70 p-3.5 sm:grid-cols-2">
                    <label className="grid gap-1 text-xs font-semibold text-campus-muted">
                      具体拾到位置（私有线索，选填）
                      <input className="campus-control bg-white font-normal" name="privatePlace" maxLength={100}
                        value={privatePlaceValue} onChange={(event) => setPrivatePlaceValue(event.target.value)}
                        placeholder="如：三楼靠窗第 4 个座位" />
                    </label>
                    <label className="grid gap-1 text-xs font-semibold text-campus-muted">
                      大概拾到时段（私有线索，选填）
                      <input className="campus-control bg-white font-normal" name="privateTime" maxLength={80}
                        value={privateTimeValue} onChange={(event) => setPrivateTimeValue(event.target.value)}
                        placeholder="如：周三晚自习结束前" />
                    </label>
                  </div>
                </section>
              )}
              <p role="alert" className="text-sm text-red-800 empty:hidden">{error}</p>
              <button className="campus-button w-full" disabled={Boolean(busy)} type="submit">
                {busy === "publish" ? "发布中…" : type === "found" ? "发布失物招领" : "发布寻物启事"}
              </button>
            </div>
          </div>
        </fieldset>
      </form>
    </main>
  );
}
