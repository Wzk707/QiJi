import type { PublicItem, StoredItem } from "@/types/api";
import { verificationDetails } from "./verification";
import { normalizeText } from "./item-text";

export function privateClues(record: StoredItem) {
  return [...verificationDetails(record.secretHint ?? "").flat(), record.privatePlace, record.privateTime]
    .filter((value): value is string => Boolean(value?.trim()));
}

export function containsPrivateClue(text: string, clues: string[]) {
  const normalized = normalizeText(text);
  return clues.some(clue => {
    const value = normalizeText(clue);
    return value.length >= 2 && normalized.includes(value);
  });
}

export function publicItem(record: StoredItem): PublicItem {
  const source = record.item;
  const item: PublicItem = {
    id: source.id, type: source.type, title: source.title, description: source.description, category: source.category,
    location: source.location, campusPlaceId: source.campusPlaceId, locationDetail: source.locationDetail,
    occurredAt: source.occurredAt, color: source.color, tags: source.tags, imageUrl: source.imageUrl,
    status: source.status, isDemo: source.isDemo, canVerify: false, createdAt: source.createdAt, updatedAt: source.updatedAt,
  };
  if (item.type !== "found") return item;
  const privateFields = [...privateClues(record), record.contactInfo ?? ""];
  return {
    ...item,
    title: containsPrivateClue(item.title, privateFields) ? item.category : item.title,
    description: containsPrivateClue(item.description, privateFields) ? item.category : item.description,
    locationDetail: undefined,
    color: "",
    tags: [],
    canVerify: false,
  };
}
