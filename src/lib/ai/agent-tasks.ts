import { embed, hasEmbedding } from "./embedding";
import { matchRecords, type Clues } from "./discovery";
import { agentClues } from "./agent-dialogue";
import { readDatabase, updateDatabase } from "@/lib/db/store";
import type { DiscoveryMatch, PostType, StoredItem } from "@/types/api";
import type { AgentDetails, AgentTask } from "@/types/agent";

type StoredMatch = Omit<DiscoveryMatch, "item"> & { itemId: string };

export interface StoredAgentTask {
  id: string;
  intent?: PostType;
  details: AgentDetails;
  clues: Clues;
  embedding?: number[];
  initial: StoredMatch[];
  updates: StoredMatch[];
}

export interface AgentPhotoDraft {
  id: string;
  embedding: number[];
  expiresAt: number;
}

function recentPhotoDrafts(photos: AgentPhotoDraft[] | undefined, exceptId?: string) {
  const now = Date.now();
  return (photos ?? []).filter(photo => photo.id !== exceptId && photo.expiresAt > now);
}

function targetTypeFor(intent?: PostType): PostType {
  return intent === "found" ? "lost" : "found";
}

export async function saveAgentPhoto(id: string, image: string) {
  const embedding = await embed({ image });
  await updateDatabase(database => {
    if (database.agentTasks?.some(task => task.id === id)) return;
    const photos = recentPhotoDrafts(database.agentPhotoDrafts, id);
    if (embedding) photos.push({ id, embedding, expiresAt: Date.now() + 24 * 60 * 60 * 1000 });
    database.agentPhotoDrafts = photos;
  });
  return embedding;
}

function compact({ item, ...match }: DiscoveryMatch): StoredMatch {
  return { itemId: item.id, ...match };
}

function taskView(task: StoredAgentTask, items: StoredItem[]): AgentTask {
  const target = targetTypeFor(task.intent);
  const candidates = new Map(items.filter(({ item }) => item.type === target && item.status !== "resolved" && item.status !== "claimed")
    .map(({ item }) => [item.id, item]));
  function visible(matches: StoredMatch[]) {
    return matches.flatMap(({ itemId, ...match }) => {
      const item = candidates.get(itemId);
      return item ? [{ ...match, item }] : [];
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

export async function getAgentTask(id: string) {
  const database = await readDatabase();
  const task = database.agentTasks?.find(task => task.id === id);
  return task && taskView(task, database.items);
}

export async function createAgentTask(id: string, details: AgentDetails, intent: PostType = "lost") {
  const snapshot = await readDatabase();
  const existing = snapshot.agentTasks?.find(task => task.id === id);
  if (existing) return taskView(existing, snapshot.items);
  const clues = agentClues(details);
  const photo = recentPhotoDrafts(snapshot.agentPhotoDrafts).find(draft => draft.id === id);
  const textEmbedding = photo ? undefined : await embed({ description: clues.text });
  return updateDatabase(database => {
    const tasks = (database.agentTasks ??= []);
    const previous = tasks.find(task => task.id === id);
    if (previous) return taskView(previous, database.items);
    const savedPhoto = recentPhotoDrafts(database.agentPhotoDrafts).find(draft => draft.id === id);
    const embedding = savedPhoto?.embedding ?? textEmbedding;
    const { matches } = matchRecords(targetTypeFor(intent), clues, database.items, embedding);
    const task: StoredAgentTask = {
      id, intent, details, clues, embedding, initial: matches.filter(match => match.score >= 55).map(compact), updates: [],
    };
    tasks.push(task);
    if (database.agentPhotoDrafts) database.agentPhotoDrafts = recentPhotoDrafts(database.agentPhotoDrafts, id);
    return taskView(task, database.items);
  });
}

export async function updateAgentTask(
  id: string,
  details: AgentDetails,
  intent: PostType = "lost",
  photoEmbedding?: number[],
) {
  const clues = agentClues(details);
  const textEmbedding = photoEmbedding ? undefined : await embed({ description: clues.text });
  return updateDatabase(database => {
    const task = database.agentTasks?.find(entry => entry.id === id);
    if (!task) return undefined;
    task.intent = intent;
    task.details = details;
    task.clues = clues;
    task.embedding = photoEmbedding ?? textEmbedding ?? task.embedding;
    const { matches } = matchRecords(targetTypeFor(intent), clues, database.items, task.embedding);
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
    if (match && match.score >= 60) task.updates.push(compact(match));
  }
}
