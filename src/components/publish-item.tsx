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

  function invalidateAiSuggestions() {
    setAiTags([]);
    setHint("");
    setNotice("");
  }

  function upload(file?: File) {
    if (!file || inFlight.current) return;
    setNotice("");
    void run("photo", async () => {
      try {
        const prepared = await preparePhoto(file);
        invalidateAiSuggestions();
        setPhoto(prepared);
        setNotice("照片已就绪，可点击右侧自动填表。");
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
      setPhotoError("请先上传照片或填写物品名称后再识别。");
      return;
    }
    setNotice("");
    void run("ai", async () => {
      const result = await campusApi.analyzeImage({ imageBase64: photo, description: textInput });
      if (!title.trim() && !["待辨认物品", "待补充名称的物品"].includes(result.title)) setTitle(result.title);
      if (!category) setCategory(result.category);
      if (!color.trim()) setColor(result.color);
      setAiTags(result.tags.slice(0, 8));
      setHint(result.suggestedSecretHint);
      setNotice("已自动填入名称与类别，请核对。");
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
      setError("请填写有效的 11 位手机号，或字母开头的 6–20 位微信号（仅支持字母、数字、下划线和短横线）。");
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
    <main id="campus-content" tabIndex={-1}>
      <div className="border-b border-campus-line bg-white">
        <div className="campus-width flex items-center justify-between gap-3 py-3">
          <h1 className="text-lg font-bold tracking-tight text-campus-ink">发布信息</h1>
          <div className="clean-tabs clean-tabs--navy" role="group" aria-label="发布类型">
            <button type="button" aria-pressed={type === "lost"} onClick={() => switchPostType("lost")}>
              寻物
            </button>
            <button type="button" aria-pressed={type === "found"} onClick={() => switchPostType("found")}>
              招领
            </button>
          </div>
        </div>
      </div>

      <div className="campus-width py-4 pb-10 sm:py-6">
        {role === "admin" && (
          <p role="status" className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-950">
            提交后将切换至「{type === "found" ? "拾主" : "失主"}」视角跟进进度。
          </p>
        )}

        <form method="post" onSubmit={(event) => { void publish(event); }}>
          <fieldset disabled={Boolean(busy)} className="min-w-0">
            <legend className="sr-only">物品发布表单</legend>
            <div className="grid items-start gap-3.5 lg:grid-cols-2">
              <div className="min-w-0 space-y-3.5">
                {/* Photo Row */}
                <section className="campus-panel p-4" aria-label="物品照片">
                  <div className="flex items-center gap-3.5">
                    {photo ? (
                      <Image unoptimized src={photo} width={72} height={72} alt="物品照片预览"
                        className="size-[4.5rem] shrink-0 rounded-lg border border-campus-line bg-slate-100 object-cover" />
                    ) : (
                      <label htmlFor="publish-photo" className="grid size-[4.5rem] shrink-0 cursor-pointer place-items-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-slate-400 hover:border-campus-brand hover:text-campus-brand">
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5h2l1.4-1.8h4.2L15.5 5h2A2.5 2.5 0 0 1 20 7.5v10a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5v-10Z" /><circle cx="12" cy="12.5" r="3" />
                        </svg>
                        <span className="sr-only">上传照片</span>
                      </label>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-campus-ink">物品照片（选填）</p>
                      <p className="mt-0.5 text-xs text-campus-muted">
                        {busy === "photo" ? "正在处理照片…" : notice || "拍照后可自动识别名称与类别"}
                      </p>
                      {photoError && <p role="alert" className="mt-1 text-xs text-red-700">{photoError}</p>}
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <label htmlFor="publish-photo" className="cursor-pointer text-xs font-semibold text-campus-brand hover:underline">
                        {photo ? "更换" : "上传"}
                      </label>
                      <button type="button" className="text-xs font-semibold text-slate-600 hover:text-campus-brand"
                        disabled={busy === "ai" || busy === "photo"} onClick={analyze}>
                        {busy === "ai" ? "识别中…" : "识别填表"}
                      </button>
                      {photo && (
                        <button type="button" className="text-xs text-slate-400 hover:text-red-700" onClick={() => {
                          setPhoto(undefined);
                          invalidateAiSuggestions();
                          setPhotoError("");
                          if (fileInput.current) fileInput.current.value = "";
                        }}>移除</button>
                      )}
                    </div>
                    <input id="publish-photo" name="photo" type="file" ref={fileInput} accept={supportedPhotos.join(",")}
                      className="sr-only" onChange={(event) => upload(event.target.files?.[0])} />
                  </div>
                </section>

                {/* Basic Info */}
                <section className="campus-panel space-y-3.5 p-4 sm:p-5" aria-labelledby="publish-basic-title">
                  <h2 id="publish-basic-title" className="text-sm font-bold text-campus-ink">基本信息</h2>
                  <label className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 border-b border-campus-line pb-2 text-xs font-semibold text-campus-muted">
                    <span>物品名称 <span className="text-red-700" aria-hidden="true">*</span></span>
                    <input className="campus-control font-normal" name="title" required maxLength={90} value={title}
                      placeholder="如：黑色折叠伞"
                      onChange={(event) => { invalidateAiSuggestions(); setTitle(event.target.value); }} />
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="grid min-w-0 gap-1.5">
                      <label htmlFor="publish-category" className="text-xs font-semibold text-campus-muted">
                        物品类别 <span className="text-red-700" aria-hidden="true">*</span>
                      </label>
                      <select id="publish-category" className="campus-control w-full" name="category" required value={category}
                        onChange={(event) => { invalidateAiSuggestions(); setCategory(ITEM_CATEGORIES.find((value) => value === event.target.value) ?? ""); }}>
                        <option value="" disabled>请选择</option>
                        {ITEM_CATEGORIES.map((value) => <option key={value}>{value}</option>)}
                      </select>
                    </div>
                    <label className="grid min-w-0 gap-1.5 text-xs font-semibold text-campus-muted">
                      颜色（选填）
                      <input className="campus-control w-full font-normal" name="color" maxLength={30} value={color}
                        placeholder="如：黑色"
                        onChange={(event) => { invalidateAiSuggestions(); setColor(event.target.value); }} />
                    </label>
                  </div>
                  <label className="grid gap-1.5 text-xs font-semibold text-campus-muted">
                    补充说明（选填）
                    <textarea className="campus-control font-normal" name="description" value={description} maxLength={1000} rows={3}
                      onChange={(event) => { invalidateAiSuggestions(); setDescription(event.target.value); }}
                      placeholder={type === "found" ? "外观特征或暂存说明（请勿透露核验用的隐藏细节）" : "外观特征、品牌或遗失经过"} />
                  </label>
                </section>
              </div>

              <div className="min-w-0 space-y-3.5">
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
                    <h2 id="publish-handoff-title" className="text-sm font-bold text-campus-ink">私密联系与防冒领</h2>
                    <div className="grid gap-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label htmlFor="publish-contact" className="text-xs font-semibold text-campus-muted">
                          联系方式 <span className="text-red-700" aria-hidden="true">*</span>
                        </label>
                        <button type="button" className="text-xs font-semibold text-campus-brand hover:underline"
                          onClick={() => setShowContact((visible) => !visible)}>
                          {showContact ? "隐藏" : "显示"}
                        </button>
                      </div>
                      <p id="publish-contact-hint" className="text-[11px] text-campus-muted">
                        11 位手机号，或字母开头的 6–20 位微信号（仅支持字母、数字、下划线和短横线），拾主通过认领后才交换
                      </p>
                      <input id="publish-contact" className="campus-control" name="contactInfo"
                        type={showContact ? "text" : "password"} autoComplete="off" required maxLength={25}
                        aria-describedby="publish-contact-hint"
                        value={contactInfo}
                        onChange={(event) => setContactInfo(event.target.value)}
                        pattern="(?:1[0-9]{10}|[A-Za-z][A-Za-z0-9_\x2D]{5,19})" placeholder="手机号或微信号" />
                    </div>
                    <div className="grid gap-1">
                      <label htmlFor="publish-secret" className="text-xs font-semibold text-campus-muted">
                        未公开验证细节（分号隔开）
                      </label>
                      <p id="publish-secret-hint" className="text-[11px] text-campus-muted">
                        填写照片和公开描述中看不到的细节
                      </p>
                      <textarea id="publish-secret" name="secretHint" className="campus-control font-normal" maxLength={400} rows={2}
                        required={!privatePlaceValue.trim() && !privateTimeValue.trim()} aria-describedby="publish-secret-hint"
                        value={secretHintValue} onChange={(event) => setSecretHintValue(event.target.value)}
                        placeholder="如：伞内有红色五角星贴纸；拉链头轻微掉漆" />
                    </div>
                    {hint && <p className="text-xs text-campus-brand">{hint}</p>}
                    {leakedClues.length > 0 && (
                      <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                        「{leakedClues[0]}」已在公开信息中出现，请改为未公开细节。
                      </p>
                    )}
                    <div className="grid gap-3 pt-1 sm:grid-cols-2">
                      <label className="grid gap-1 text-xs font-semibold text-campus-muted">
                        具体拾到位置（私有，选填）
                        <input className="campus-control font-normal" name="privatePlace" maxLength={100}
                          value={privatePlaceValue} onChange={(event) => setPrivatePlaceValue(event.target.value)}
                          placeholder="如：三楼靠窗第 4 座" />
                      </label>
                      <label className="grid gap-1 text-xs font-semibold text-campus-muted">
                        大概拾到时段（私有，选填）
                        <input className="campus-control font-normal" name="privateTime" maxLength={80}
                          value={privateTimeValue} onChange={(event) => setPrivateTimeValue(event.target.value)}
                          placeholder="如：周三晚自习结束前" />
                      </label>
                    </div>
                  </section>
                )}

              </div>
            </div>
            <div className="mt-3 space-y-2 border-t border-campus-line bg-campus-bg py-2 max-[899px]:sticky max-[899px]:bottom-[calc(3.8rem+env(safe-area-inset-bottom))] max-[899px]:z-10">
              <p role="alert" className="text-sm text-red-800 empty:hidden">{error}</p>
              <button className="campus-button w-full" disabled={Boolean(busy)} type="submit">
                {busy === "publish" ? "发布中…" : type === "found" ? "发布失物招领" : "发布寻物启事"}
              </button>
            </div>
          </fieldset>
        </form>
      </div>
    </main>
  );
}
