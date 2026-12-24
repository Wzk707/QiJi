import { publicItem } from "@/lib/db/public-item";
import { embed, hasEmbedding } from "./embedding";
import { matchRecords, type Clues } from "./discovery";
import { agentClues } from "./agent-dialogue";
import { readDatabase, updateDatabase } from "@/lib/db/store";
import { findCampusLandmark, type DiscoveryMatch, type PostType, type StoredItem } from "@/types/api";
import { normalizeText } from "@/lib/db/item-text";
import type { AgentDetails, AgentTask } from "@/types/agent";

type StoredMatch = Omit<DiscoveryMatch, "item"> & { itemId: string };

export interface StoredAgentTask {
  id: string;
  session?: string;
  intent?: PostType;
  details: AgentDetails;
  clues: Clues;
  embedding?: number[];
  initial: StoredMatch[];
  updates: StoredMatch[];
}

export interface AgentPhotoDraft {
  id: string;
  session: string;
  embedding: number[];
  expiresAt: number;
}

function recentPhotoDrafts(photos: AgentPhotoDraft[] | undefined, session: string, exceptId?: string) {
  const now = Date.now();
  return (photos ?? []).filter(photo => photo.session && (photo.id !== exceptId || photo.session !== session) && photo.expiresAt > now);
}

function targetTypeFor(intent?: PostType): PostType {
  return intent === "found" ? "lost" : "found";
}

export async function saveAgentPhoto(id: string, session: string, image: string) {
  const embedding = await embed({ image });
  if (!embedding) return undefined;
  await updateDatabase(database => {
    if (database.agentTasks?.some(task => task.id === id && task.session === session)) return;
    const photos = recentPhotoDrafts(database.agentPhotoDrafts, session, id);
    photos.push({ id, session, embedding, expiresAt: Date.now() + 24 * 60 * 60 * 1000 });
    database.agentPhotoDrafts = photos.slice(-100);
  });
  return embedding;
}

function compact({ item, ...match }: DiscoveryMatch): StoredMatch {
  return { itemId: item.id, ...match };
}

function taskView(task: StoredAgentTask, items: StoredItem[]): AgentTask {
  const target = targetTypeFor(task.intent);
  const candidates = new Map(items.filter(({ item }) => item.type === target && item.status !== "resolved" && item.status !== "claimed")
    .map(record => [record.item.id, publicItem(record)]));
  function visible(matches: StoredMatch[]) {
    return matches.flatMap(({ itemId, ...match }) => {
      const item = candidates.get(itemId);
      return item ? [{ ...match, item, reason: item.type === "found" ? "记录与寻物线索相近。" : match.reason }] : [];
    });
  }
  return {
    id: task.id,
    intent: task.intent ?? "lost",
    details: task.details,
    initial: visible(task.initial),
    updates: visible(task.updates),
  };
}

export function getAgentTask(database: Awaited<ReturnType<typeof readDatabase>>, id: string, session: string) {
  const task = database.agentTasks?.find(task => task.id === id && task.session === session);
  return task && taskView(task, database.items);
}

function sameLostTask(task: StoredAgentTask, session: string, details: AgentDetails, intent: PostType) {
  if (intent !== "lost" || (task.intent ?? "lost") !== "lost" || task.session !== session) return false;
  const item = normalizeText(details.item ?? "");
  const place = normalizeText(details.place ?? "");
  if (!item || !place) return false;
  const placeKey = (value: string) => findCampusLandmark(value)?.place.id ?? normalizeText(value);
  return item === normalizeText(task.details.item ?? "") &&
    placeKey(details.place ?? "") === placeKey(task.details.place ?? "");
}

export async function createAgentTask(id: string, session: string, details: AgentDetails, intent: PostType = "lost") {
  const snapshot = await readDatabase();
  const existing = snapshot.agentTasks?.find(task => task.id === id && task.session === session)
    ?? snapshot.agentTasks?.find(task => sameLostTask(task, session, details, intent));
  if (existing) return taskView(existing, snapshot.items);
  const clues = agentClues(details);
  const photo = recentPhotoDrafts(snapshot.agentPhotoDrafts, session).find(draft => draft.id === id && draft.session === session);
  const textEmbedding = photo ? undefined : await embed({ description: clues.text });
  return updateDatabase(database => {
    const tasks = (database.agentTasks ??= []);
    const previous = tasks.find(task => task.id === id && task.session === session)
      ?? tasks.find(task => sameLostTask(task, session, details, intent));
    if (previous) return taskView(previous, database.items);
    const savedPhoto = recentPhotoDrafts(database.agentPhotoDrafts, session).find(draft => draft.id === id && draft.session === session);
    const embedding = savedPhoto?.embedding ?? textEmbedding;
    const taskClues: Clues = { ...clues, hasImage: Boolean(savedPhoto) };
    const { matches } = matchRecords(targetTypeFor(intent), taskClues, database.items, embedding);
    const task: StoredAgentTask = {
      id, session, intent, details, clues: taskClues, embedding, initial: matches.filter(match => match.score >= 55).map(compact), updates: [],
    };
    tasks.push(task);
    if (database.agentPhotoDrafts) database.agentPhotoDrafts = recentPhotoDrafts(database.agentPhotoDrafts, session, id);
    return taskView(task, database.items);
  });
}

export async function updateAgentTask(
  id: string,
  session: string,
  details: AgentDetails,
  intent: PostType = "lost",
  photoEmbedding?: number[],
) {
  const clues = agentClues(details);
  const textEmbedding = photoEmbedding ? undefined : await embed({ description: clues.text });
  return updateDatabase(database => {
    const task = database.agentTasks?.find(entry => entry.id === id && entry.session === session);
    if (!task) return undefined;
    const taskClues: Clues = { ...clues, hasImage: Boolean(photoEmbedding || (!textEmbedding && task.clues.hasImage)) };
    task.intent = intent;
    task.details = details;
    task.clues = taskClues;
    task.embedding = photoEmbedding ?? textEmbedding ?? task.embedding;
    const { matches } = matchRecords(targetTypeFor(intent), taskClues, database.items, task.embedding);
    task.initial = matches.filter(match => match.score >= 55).map(compact);
    const initialIds = new Set(task.initial.map(match => match.itemId));
    task.updates = task.updates.filter(match => !initialIds.has(match.itemId));
    return taskView(task, database.items);
  });
}

export function notifyAgentTasks(tasks: StoredAgentTask[] | undefined, record: StoredItem) {
  for (const task of tasks ?? []) {
    const target = targetTypeFor(task.intent);
    if (record.item.type !== target) continue;
    if (task.initial.some(match => match.itemId === record.item.id)
      || task.updates.some(match => match.itemId === record.item.id)) continue;
    const [match] = matchRecords(target, task.clues, [record], hasEmbedding(task.embedding) ? task.embedding : undefined).matches;
    if (match && match.score >= 60) {
      task.updates.push(compact(match));
      if (task.updates.length > 50) task.updates.splice(0, task.updates.length - 50);
    }
  }
}
