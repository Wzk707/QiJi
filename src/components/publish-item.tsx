"use client";

import { preparePhoto, supportedPhotos } from "@/lib/item-photo";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { campusApi, getErrorMessage, itemHref } from "@/lib/api-client";
import { itemKind } from "@/lib/ai/features";
import { profileContact, readProfile } from "@/lib/profile";
import {
  type CampusLocation, type CampusPlaceId, type CreateItemInput, type ItemCategory, type PostType,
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

const MAX_TAGS = 8;
const MAX_TAG_LENGTH = 30;

function parseTagInput(raw: string): string[] {
  return raw
    .split(/[,，、;；\n]+/u)
    .map((part) => part.trim().replace(/^#+/, "").trim())
    .filter(Boolean);
}

function mergeTags(current: string[], incoming: string[]): { tags: string[]; error: string } {
  const next = [...current];
  for (const tag of incoming) {
    if (tag.length > MAX_TAG_LENGTH) return { tags: current, error: `单个标签不能超过 ${MAX_TAG_LENGTH} 个字符。` };
    if (next.includes(tag)) continue;
    if (next.length >= MAX_TAGS) return { tags: current, error: `最多添加 ${MAX_TAGS} 个标签，请先移除不需要的标签。` };
    next.push(tag);
  }
  return { tags: next, error: "" };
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
  const type: PostType = initialType ?? (!task && role === "finder" ? "found" : "lost");
  const [location, setLocation] = useState<CampusLocation | "">(initialLocation ?? "");
  const [placeId, setPlaceId] = useState<CampusPlaceId | undefined>(initialPlaceId);
  const [title, setTitle] = useState(initialTitle);
  const [aiCategory, setAiCategory] = useState<ItemCategory | undefined>(initialCategory);
  const [description, setDescription] = useState(initialDescription);
  const [color, setColor] = useState(initialColor);
  const [locationDetail, setLocationDetail] = useState("");
  const [contactInfo, setContactInfo] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [tagError, setTagError] = useState("");
  const [photo, setPhoto] = useState<string>();
  const [secretHintValue, setSecretHintValue] = useState("");
  const [privatePlaceValue, setPrivatePlaceValue] = useState("");
  const [privateTimeValue, setPrivateTimeValue] = useState("");
  const [notice, setNotice] = useState("");
  const [hint, setHint] = useState("");
  const [photoError, setPhotoError] = useState("");
  const [error, setError] = useState("");
  const [showContact, setShowContact] = useState(false);
  const [contactAutoFilled, setContactAutoFilled] = useState(false);
  const [busy, setBusy] = useState<"photo" | "ai" | "publish">();
  const inFlight = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (type !== "found") return;
    const timer = window.setTimeout(() => {
      const savedContact = profileContact(readProfile());
      if (!savedContact) return;
      setContactInfo((current) => current || savedContact);
      setContactAutoFilled(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [type]);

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

  function clearAiFeedback() {
    setHint("");
    setNotice("");
  }

  function addTags() {
    const incoming = parseTagInput(tagInput);
    if (incoming.length === 0) {
      setTagInput("");
      setTagError("");
      return;
    }
    const merged = mergeTags(tags, incoming);
    setTags(merged.tags);
    setTagError(merged.error);
    if (!merged.error) setTagInput("");
  }

  function removeTag(tag: string) {
    setTags((current) => current.filter((value) => value !== tag));
    setTagError("");
  }

  function upload(file?: File) {
    if (!file || inFlight.current) return;
    setNotice("");
    void run("photo", async () => {
      try {
        const prepared = await preparePhoto(file);
        clearAiFeedback();
        setPhoto(prepared);
        setNotice("照片已就绪，发布后将在物品详情中显示。");
      } catch (err) {
        if (fileInput.current) fileInput.current.value = "";
        throw err;
      }
    });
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
      setAiCategory(result.category);
      if (!color.trim()) setColor(result.color);
      setTags((current) => {
        const room = Math.max(0, MAX_TAGS - current.length);
        return mergeTags(current, result.tags.slice(0, room)).tags;
      });
      setTagError("");
      setHint(result.suggestedSecretHint);
      setNotice(result.usedMock
        ? "已生成本地草稿，请核对名称和特征。"
        : "AI 草稿已生成，请核对名称和特征。");
    });
  }

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!location || !title.trim()) {
      setError("请填写物品名称，并选择物品地点。");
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
    const pendingTags = mergeTags(tags, parseTagInput(tagInput));
    if (pendingTags.error) {
      setTagError(pendingTags.error);
      setError(pendingTags.error);
      return;
    }
    if (pendingTags.tags.length === 0) {
      const message = "请至少添加 1 个物品标签。";
      setTagError(message);
      setError(message);
      return;
    }
    setTags(pendingTags.tags);
    setTagInput("");
    setTagError("");
    const category = itemKind([title, description, color, ...pendingTags.tags].join(" "))?.kind.category
      ?? aiCategory
      ?? "其他";
    const input: CreateItemInput = {
      type, title: title.trim(), description: description.trim() || title.trim(),
      category, color: color.trim(), tags: pendingTags.tags, location, campusPlaceId: placeId,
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
      <div className="mb-4">
        <h1 className="app-page-title">{type === "found" ? "发布失物招领" : "发布寻物启事"}</h1>
      </div>
      {role === "admin" && (
        <p role="status" className="mb-4 rounded-xl border border-amber-200 bg-amber-50/85 px-3.5 py-2 text-xs font-medium text-amber-950">
          提交后将自动切换至「{type === "found" ? "拾主" : "失主"}」身份跟进进度。
        </p>
      )}
      <form method="post" onSubmit={(event) => { void publish(event); }}>
        <fieldset disabled={Boolean(busy)} className="min-w-0">
          <legend className="sr-only">物品发布表单</legend>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <section className="campus-panel min-w-0 space-y-4 p-4 sm:p-5" aria-labelledby="publish-description-title">
              <div className="flex items-center justify-between gap-2">
                <h2 id="publish-description-title" className="text-base font-bold text-campus-ink">1. 物品信息</h2>
                <button type="button" className="campus-button ai-button min-h-9 shrink-0 px-3 text-xs"
                  disabled={busy === "ai" || busy === "photo"} onClick={analyze}>
                  <span aria-hidden="true">✦</span>
                  {busy === "ai" ? "识别中…" : "AI 帮填"}
                </button>
              </div>

              <div className="grid gap-1.5">
                <label htmlFor="publish-photo" className="photo-dropzone">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="3" y="5" width="18" height="14" rx="2.5" /><circle cx="9" cy="10" r="1.5" /><path d="m21 15-4.5-4.5L9 18" />
                  </svg>
                  <span className="text-sm font-semibold">{photo ? "更换照片" : "上传照片（选填）"}</span>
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
                    clearAiFeedback();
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
                  onChange={(event) => { clearAiFeedback(); setTitle(event.target.value); }} />
              </label>

              <label className="grid min-w-0 gap-1.5 text-xs font-semibold text-campus-muted">
                颜色（选填）
                <input className="campus-control w-full font-normal" name="color" maxLength={30} value={color}
                  placeholder="如：黑色"
                  onChange={(event) => { clearAiFeedback(); setColor(event.target.value); }} />
              </label>

              <div className="grid gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="publish-tags" className="text-xs font-semibold text-campus-ink">
                    物品标签 <span className="text-red-700" aria-hidden="true">*</span>
                  </label>
                  <span className="text-[11px] tabular-nums text-campus-muted" aria-live="polite">
                    已添加 {tags.length}/{MAX_TAGS}
                  </span>
                </div>
                {tags.length > 0 && (
                  <ul className="flex flex-wrap gap-1.5" aria-label="已添加的物品标签">
                    {tags.map((tag) => (
                      <li key={tag} className="inline-flex items-center gap-1 rounded-full border border-campus-line bg-campus-bg py-1 pl-3 pr-1 text-xs font-medium text-campus-ink">
                        <span># {tag}</span>
                        <button type="button" aria-label={`移除标签 ${tag}`}
                          className="inline-flex h-5 w-5 items-center justify-center rounded-full text-campus-muted hover:bg-white hover:text-campus-ink"
                          onClick={() => removeTag(tag)}>
                          ×
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="flex gap-2">
                  <input id="publish-tags" className="campus-control min-w-0 flex-1 font-normal" name="tagDraft"
                    value={tagInput} maxLength={260} autoComplete="off" enterKeyHint="done"
                    aria-describedby="publish-tags-hint" aria-invalid={Boolean(tagError)}
                    placeholder="如：折叠伞、自动开合，回车或逗号添加"
                    onChange={(event) => { setTagInput(event.target.value); if (tagError) setTagError(""); }}
                    onKeyDown={(event) => {
                      if (event.nativeEvent.isComposing) return;
                      if (event.key === "Enter" || event.key === "," || event.key === "，" || event.key === "、" || event.key === ";" || event.key === "；") {
                        event.preventDefault();
                        addTags();
                      }
                    }}
                    onBlur={() => { if (tagInput.trim()) addTags(); }} />
                  <button type="button" className="campus-button campus-button--secondary min-h-11 shrink-0 px-3 text-xs"
                    disabled={!tagInput.trim()} onClick={addTags}>
                    添加标签
                  </button>
                </div>
                <p id="publish-tags-hint" className="text-[11px] text-campus-muted">
                  至少添加 1 个标签，最多 {MAX_TAGS} 个；支持一次输入多个并用逗号分隔，每个标签不超过 {MAX_TAG_LENGTH} 字；AI 帮填的建议标签也会出现在这里，可自行增删。
                </p>
                {tagError && <p role="alert" className="text-xs text-red-800">{tagError}</p>}
              </div>

              <label className="grid gap-1.5 text-xs font-semibold text-campus-muted">
                补充说明（选填）
                <textarea className="campus-control font-normal" name="description" value={description} maxLength={1000} rows={3}
                  onChange={(event) => { clearAiFeedback(); setDescription(event.target.value); }}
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
                      {clueCount >= 2 ? "✦ 已填写核验线索，发布后校验" : `建议填写 2 项线索（${clueCount}/2）`}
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
                      11 位手机号，或字母开头的 6–20 位微信号（仅支持字母、数字、下划线和短横线），核验通过后才展示
                      {contactAutoFilled && contactInfo && (
                        <span className="font-semibold text-campus-brand">（已从「我的 → 个人信息」自动带入）</span>
                      )}
                    </p>
                    <input id="publish-contact" className="campus-control" name="contactInfo"
                      type={showContact ? "text" : "password"} autoComplete="off" required maxLength={25}
                      aria-describedby="publish-contact-hint"
                      value={contactInfo}
                      onChange={(event) => { setContactInfo(event.target.value); setContactAutoFilled(false); }}
                      pattern="(?:1[0-9]{10}|[A-Za-z][A-Za-z0-9_\x2D]{5,19})" placeholder="手机号或微信号" />
                  </div>
                  <div className="grid gap-1">
                    <label htmlFor="publish-secret" className="text-xs font-semibold text-campus-muted">
                      隐藏核验线索（选填，分号隔开）
                    </label>
                    <p id="publish-secret-hint" className="text-[11px] text-campus-muted">
                      填写照片和公开描述中看不到的细节
                    </p>
                    <textarea id="publish-secret" name="secretHint" className="campus-control font-normal" maxLength={400} rows={2}
                      aria-describedby="publish-secret-hint"
                      value={secretHintValue} onChange={(event) => setSecretHintValue(event.target.value)}
                      placeholder="如：伞内有红色五角星贴纸；拉链头轻微掉漆" />
                  </div>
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
