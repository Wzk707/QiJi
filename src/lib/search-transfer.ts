export interface PendingSearchPhoto {
  dataUrl: string;
  name: string;
}

const STORAGE_KEY = "campus:pending-search-photo";
let memoryPhoto: PendingSearchPhoto | undefined;

export function savePendingSearchPhoto(photo: PendingSearchPhoto) {
  memoryPhoto = photo;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(photo));
  } catch {
    // Client-side navigation keeps module memory even when storage is unavailable.
  }
}

export function takePendingSearchPhoto(): PendingSearchPhoto | undefined {
  const photo = memoryPhoto;
  memoryPhoto = undefined;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    window.sessionStorage.removeItem(STORAGE_KEY);
    if (photo) return photo;
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as Partial<PendingSearchPhoto>;
    if (typeof parsed.dataUrl === "string" && parsed.dataUrl.startsWith("data:image/") && typeof parsed.name === "string") {
      return { dataUrl: parsed.dataUrl, name: parsed.name };
    }
  } catch {
    // Fall back to in-memory handoff.
  }
  return photo;
}
