import { readDatabase, storageEngineInfo, updateDatabase } from "../src/lib/db/store";
import { ImageStorageError, saveImageDataUrl } from "../src/lib/image-storage";

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const snapshot = await readDatabase();
  const targets = snapshot.items.filter(({ item }) => /^data:image\//i.test(item.imageUrl ?? ""));
  const replacements = new Map<string, string>();
  const failed: Array<{ id: string; reason: string }> = [];

  for (const record of targets) {
    if (dryRun) continue;
    try {
      replacements.set(record.item.id, await saveImageDataUrl(record.item.imageUrl!));
    } catch (error) {
      failed.push({
        id: record.item.id,
        reason: error instanceof ImageStorageError ? `${error.code}: ${error.message}` : "无法处理图片",
      });
    }
  }

  if (replacements.size > 0) {
    await updateDatabase(database => {
      for (const record of database.items) {
        const next = replacements.get(record.item.id);
        if (next) record.item.imageUrl = next;
      }
    });
  }

  console.log(JSON.stringify({
    mode: storageEngineInfo().engine,
    dryRun,
    scannedItems: snapshot.items.length,
    dataUrlImages: targets.length,
    migrated: replacements.size,
    failed,
    ok: failed.length === 0,
  }, null, 2));

  if (failed.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(`[图片迁移失败] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
