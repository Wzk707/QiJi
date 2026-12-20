import { embed, hasEmbedding } from "./embedding";
import { matchFoundRecords, type Clues } from "./discovery";
import { agentClues } from "./agent-dialogue";
import { readDatabase, updateDatabase } from "@/lib/db/store";
import type { DiscoveryMatch, StoredItem } from "@/types/api";
import type { AgentDetails, AgentTask } from "@/types/agent";

type StoredMatch = Omit<DiscoveryMatch, "item"> & { itemId: string };

export interface StoredAgentTask {
  id: string;
  details: AgentDetails;
  clues: Clues;
  embedding?: number[];
  initial: StoredMatch[];
  updates: StoredMatch[];
}

function compact({ item, ...match }: DiscoveryMatch): StoredMatch {
  return { itemId: item.id, ...match };
}

function taskView(task: StoredAgentTask, items: StoredItem[]): AgentTask {
  const found = new Map(items.filter(({ item }) => item.type === "found" && item.status !== "resolved" && item.status !== "claimed")
    .map(({ item }) => [item.id, item]));
  function visible(matches: StoredMatch[]) {
    return matches.flatMap(({ itemId, ...match }) => {
      const item = found.get(itemId);
      return item ? [{ ...match, item }] : [];
    });
  }
  return { id: task.id, details: task.details, initial: visible(task.initial), updates: visible(task.updates) };
}

export async function getAgentTask(id: string) {
  const database = await readDatabase();
  const task = database.agentTasks?.find(task => task.id === id);
  return task && taskView(task, database.items);
}

export async function createAgentTask(id: string, details: AgentDetails) {
  const existing = await getAgentTask(id);
  if (existing) return existing;
  const clues = agentClues(details);
  const embedding = await embed({ description: clues.text });
  return updateDatabase(database => {
    const tasks = (database.agentTasks ??= []);
    const previous = tasks.find(task => task.id === id);
    if (previous) return taskView(previous, database.items);
    const { matches } = matchFoundRecords(clues, database.items, embedding);
    const task: StoredAgentTask = {
      id, details, clues, embedding, initial: matches.filter(match => match.score >= 55).map(compact), updates: [],
    };
    tasks.push(task);
    return taskView(task, database.items);
  });
}

export function notifyAgentTasks(tasks: StoredAgentTask[] | undefined, record: StoredItem) {
  if (record.item.type !== "found") return;
  for (const task of tasks ?? []) {
    const [match] = matchFoundRecords(task.clues, [record], hasEmbedding(task.embedding) ? task.embedding : undefined).matches;
    if (match && match.score >= 60) task.updates.push(compact(match));
  }
}
