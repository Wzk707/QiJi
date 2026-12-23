"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  EMPTY_PROFILE, normalizeProfile, profileContact, readProfile, saveProfile, validateProfile,
  type CampusProfile, type PreferredContact,
} from "@/lib/profile";

function InfoTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-campus-line bg-campus-bg/50 px-3.5 py-2.5">
      <dt className="text-[11px] font-medium text-campus-muted">{label}</dt>
      <dd className="mt-0.5 break-all text-sm font-semibold text-campus-ink">{value || "未填写"}</dd>
    </div>
  );
}

export function ProfilePanel() {
  const [profile, setProfile] = useState<CampusProfile>(EMPTY_PROFILE);
  const [draft, setDraft] = useState<CampusProfile>(EMPTY_PROFILE);
  const [editing, setEditing] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setProfile(readProfile());
      setLoaded(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  function startEdit() {
    setDraft(profile);
    setError("");
    setNotice("");
    setEditing(true);
  }

  function cancelEdit() {
    setDraft(profile);
    setError("");
    setEditing(false);
  }

  function update<K extends keyof CampusProfile>(key: K, value: CampusProfile[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
    if (error) setError("");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalized = normalizeProfile(draft);
    const problem = validateProfile(normalized);
    if (problem) {
      setError(problem);
      return;
    }
    const saved = saveProfile(normalized);
    setProfile(saved);
    setDraft(saved);
    setError("");
    setEditing(false);
    setNotice("个人信息已保存，下次发布物品时会自动带入默认联系方式。");
  }

  const hasProfile = Boolean(profile.name || profile.studentId || profile.college || profile.phone || profile.wechat);
  const defaultContact = profileContact(profile);

  return (
    <section className="campus-panel p-5 sm:p-6" aria-labelledby="me-profile-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="me-profile-heading" className="text-lg font-bold sm:text-xl">个人信息</h2>
        </div>
        {!editing && loaded && (
          <button type="button" className="campus-button campus-button--secondary min-h-9 px-3.5 text-xs" onClick={startEdit}>
            {hasProfile ? "编辑资料" : "填写资料"}
          </button>
        )}
      </div>

      {notice && !editing && (
        <p role="status" className="mt-3 rounded-xl border border-campus-line bg-campus-soft/60 px-3 py-2 text-xs font-medium text-campus-deep">
          {notice}
        </p>
      )}

      {editing ? (
        <form onSubmit={submit} className="mt-4 space-y-4">
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            <label className="grid gap-1.5 text-xs font-semibold text-campus-muted">
              姓名 / 昵称
              <input className="campus-control w-full font-normal" value={draft.name} maxLength={30}
                placeholder="如：陈同学" onChange={(event) => update("name", event.target.value)} />
            </label>
            <label className="grid gap-1.5 text-xs font-semibold text-campus-muted">
              学号
              <input className="campus-control w-full font-normal" value={draft.studentId} maxLength={30}
                placeholder="如：20250101" onChange={(event) => update("studentId", event.target.value)} />
            </label>
            <label className="grid gap-1.5 text-xs font-semibold text-campus-muted">
              学院 / 班级
              <input className="campus-control w-full font-normal" value={draft.college} maxLength={40}
                placeholder="如：计算机与大数据学院" onChange={(event) => update("college", event.target.value)} />
            </label>
            <label className="grid gap-1.5 text-xs font-semibold text-campus-muted">
              手机号
              <input className="campus-control w-full font-normal" type="tel" inputMode="numeric" value={draft.phone} maxLength={11}
                placeholder="11 位手机号" onChange={(event) => update("phone", event.target.value)} />
            </label>
            <label className="grid gap-1.5 text-xs font-semibold text-campus-muted">
              微信号
              <input className="campus-control w-full font-normal" value={draft.wechat} maxLength={20}
                placeholder="字母开头，6–20 位" onChange={(event) => update("wechat", event.target.value)} />
            </label>
            <label className="grid gap-1.5 text-xs font-semibold text-campus-muted">
              默认联系方式
              <select className="campus-control w-full font-normal" value={draft.preferredContact}
                onChange={(event) => update("preferredContact", event.target.value as PreferredContact)}>
                <option value="phone">手机号</option>
                <option value="wechat">微信号</option>
              </select>
            </label>
          </div>
          <p className="text-[11px] leading-relaxed text-campus-muted">
            手机号须为 11 位数字；微信号须以字母开头，6–20 位字母、数字、下划线或短横线。发布失物招领时会优先填入所选的默认联系方式。
          </p>
          {error && <p role="alert" className="text-xs font-medium text-red-800">{error}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" className="campus-button min-h-10 px-4 text-sm">保存资料</button>
            <button type="button" className="campus-button campus-button--secondary min-h-10 px-4 text-sm" onClick={cancelEdit}>
              取消
            </button>
          </div>
        </form>
      ) : !loaded ? (
        <div className="mt-4 space-y-2" role="status" aria-label="正在读取个人信息">
          <div className="campus-skeleton h-4 w-2/3" />
          <div className="campus-skeleton h-4 w-1/2" />
        </div>
      ) : hasProfile ? (
        <dl className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          <InfoTile label="姓名 / 昵称" value={profile.name} />
          <InfoTile label="学号" value={profile.studentId} />
          <InfoTile label="学院 / 班级" value={profile.college} />
          <InfoTile label="手机号" value={profile.phone} />
          <InfoTile label="微信号" value={profile.wechat} />
          <InfoTile label="默认带入的联系方式" value={defaultContact} />
        </dl>
      ) : (
        <p className="mt-3 text-sm text-campus-muted">尚未填写个人信息。</p>
      )}
    </section>
  );
}
