import { embed, hasEmbedding, itemEmbeddingText } from "../src/lib/ai/embedding";
import { readDatabase, updateDatabase } from "../src/lib/db/store";
import { seedFingerprint } from "../src/lib/db/seed-embeddings";

async function main() {
  const { items } = await readDatabase();
  const pending = items.filter(({ item, embedding }) => item.isDemo && !hasEmbedding(embedding));
  if (pending.length && !process.env.DASHSCOPE_API_KEY?.trim()) throw new Error("请先配置 DASHSCOPE_API_KEY。");
  let completed = 0;
  for (const { item } of pending) {
    const embedding = await embed({ image: item.imageUrl, description: itemEmbeddingText(item) });
    if (!embedding) continue;
    const saved = await updateDatabase(({ items }) => {
      const current = items.find(record => record.item.id === item.id && record.item.createdAt === item.createdAt);
      if (!current || hasEmbedding(current.embedding) || seedFingerprint(current.item) !== seedFingerprint(item)) return false;
      current.embedding = embedding;
      return true;
    });
    if (saved) completed++;
  }
  console.log(`模拟物品向量补算：${completed}/${pending.length} 条，已有向量的记录已跳过。`);
  if (completed !== pending.length) process.exitCode = 1;
}

void main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
