import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { Item, StoredItem } from "@/types/api";
import { hasEmbedding } from "../ai/embedding-vector.mjs";
import { writeJson } from "./json-file";
import { seedItems } from "./seed";

export function seedFingerprint(item: Item) {
  return createHash("sha256").update(JSON.stringify([item.title, item.description, item.imageUrl ?? null])).digest("hex");
}

const fingerprints = new Map(seedItems().map(({ item }) => [item.id, seedFingerprint(item)]));
type Entry = { fingerprint: string; embedding: number[] };

async function readCache(file: string) {
  const entries = new Map<string, Entry>();
  try {
    const saved = JSON.parse(await readFile(file, "utf8"));
    for (const [id, hash] of fingerprints) {
      const entry = saved?.[id];
      if (entry?.fingerprint === hash && hasEmbedding(entry.embedding)) {
        entries.set(id, { fingerprint: hash, embedding: entry.embedding });
      }
    }
  } catch {
    // A cold or damaged cache is rebuilt from valid database vectors.
  }
  return entries;
}

/** Returns true when missing database vectors were restored. */
export async function syncSeedEmbeddings(file: string, items: StoredItem[], previous: StoredItem[] = []) {
  const entries = await readCache(file);
  let changed = false;
  let restored = false;
  for (const { item, embedding } of [...previous, ...items]) {
    const fingerprint = fingerprints.get(item.id);
    if (!item.isDemo || !fingerprint || !hasEmbedding(embedding) || seedFingerprint(item) !== fingerprint) continue;
    const cached = entries.get(item.id)?.embedding;
    if (cached && embedding.every((n, i) => n === cached[i])) continue;
    entries.set(item.id, { fingerprint, embedding });
    changed = true;
  }
  for (const record of items) {
    const entry = entries.get(record.item.id);
    if (entry && record.item.isDemo && !hasEmbedding(record.embedding) && seedFingerprint(record.item) === entry.fingerprint) {
      record.embedding = entry.embedding;
      restored = true;
    }
  }
  if (changed) await writeJson(file, Object.fromEntries(entries)).catch(() => undefined);
  return restored;
}
