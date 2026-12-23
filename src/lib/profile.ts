export const PROFILE_KEY = "campus:profile";
export const PROFILE_EVENT = "campus:profile-updated";

export const PREFERRED_CONTACTS = ["phone", "wechat"] as const;
export type PreferredContact = (typeof PREFERRED_CONTACTS)[number];

export interface CampusProfile {
  name: string;
  studentId: string;
  college: string;
  phone: string;
  wechat: string;
  preferredContact: PreferredContact;
}

export const EMPTY_PROFILE: CampusProfile = {
  name: "",
  studentId: "",
  college: "",
  phone: "",
  wechat: "",
  preferredContact: "phone",
};

export const PHONE_PATTERN = /^1\d{10}$/;
export const WECHAT_PATTERN = /^[A-Za-z][A-Za-z0-9_-]{5,19}$/;

function cleaned(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function normalizeProfile(value: unknown): CampusProfile {
  const input = value && typeof value === "object" ? value as Record<string, unknown> : {};
  return {
    name: cleaned(input.name, 30),
    studentId: cleaned(input.studentId, 30),
    college: cleaned(input.college, 40),
    phone: cleaned(input.phone, 11),
    wechat: cleaned(input.wechat, 20),
    preferredContact: PREFERRED_CONTACTS.find((item) => item === input.preferredContact) ?? "phone",
  };
}

export function readProfile(): CampusProfile {
  if (typeof window === "undefined") return EMPTY_PROFILE;
  try {
    const raw = window.localStorage.getItem(PROFILE_KEY);
    return raw ? normalizeProfile(JSON.parse(raw)) : EMPTY_PROFILE;
  } catch {
    return EMPTY_PROFILE;
  }
}

export function saveProfile(profile: CampusProfile) {
  const normalized = normalizeProfile(profile);
  try {
    window.localStorage.setItem(PROFILE_KEY, JSON.stringify(normalized));
  } catch {
    // Private mode or full storage: still notify listeners in this tab.
  }
  window.dispatchEvent(new Event(PROFILE_EVENT));
  return normalized;
}

export function profileContact(profile: CampusProfile): string {
  const phone = PHONE_PATTERN.test(profile.phone) ? profile.phone : "";
  const wechat = WECHAT_PATTERN.test(profile.wechat) ? profile.wechat : "";
  if (profile.preferredContact === "wechat") return wechat || phone;
  return phone || wechat;
}

export function validateProfile(profile: CampusProfile): string {
  if (profile.phone && !PHONE_PATTERN.test(profile.phone)) return "手机号须为以 1 开头的 11 位数字。";
  if (profile.wechat && !WECHAT_PATTERN.test(profile.wechat)) return "微信号须以字母开头，为 6–20 位字母、数字、下划线或短横线。";
  if (profile.preferredContact === "phone" && !profile.phone && profile.wechat) return "默认联系方式选了手机号，请填写手机号或改为微信号。";
  if (profile.preferredContact === "wechat" && !profile.wechat && profile.phone) return "默认联系方式选了微信号，请填写微信号或改为手机号。";
  return "";
}
