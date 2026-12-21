import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, unlinkSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

function argValue(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function sha256(filePath) {
  return createHash("sha256").update(readFileSync(filePath)).digest("hex");
}

function isSqliteFile(filePath) {
  return /\.(?:sqlite|sqlite3|db)$/i.test(filePath);
}

function getSqliteModule() {
  return typeof process.getBuiltinModule === "function" ? process.getBuiltinModule("node:sqlite") : undefined;
}

function verifySqlite(filePath) {
  const mod = getSqliteModule();
  if (!mod) throw new Error("当前 Node.js 运行时不支持 node:sqlite");
  const db = new mod.DatabaseSync(filePath);
  try {
    const check = db.prepare("PRAGMA quick_check;").get();
    const value = check ? Object.values(check)[0] : "unknown";
    if (value !== "ok") throw new Error(`SQLite 校验未通过：${value}`);
    const items = db.prepare("SELECT COUNT(*) AS count FROM items").get();
    return Number(items?.count ?? 0);
  } finally {
    db.close();
  }
}

function verifyJson(filePath) {
  const parsed = JSON.parse(readFileSync(filePath, "utf8"));
  if (parsed?.version !== 1 || !Array.isArray(parsed.items) || !Array.isArray(parsed.claims)) {
    throw new Error("JSON 备份结构无效");
  }
  return parsed.items.length;
}

function runBackup() {
  const defaultTarget = process.env.CAMPUS_SQLITE_FILE?.trim()
    || process.env.CAMPUS_DATA_FILE?.trim()
    || (existsSync(resolve("data/campus.sqlite")) ? "data/campus.sqlite" : "data/campus.json");
  const target = resolve(argValue("--target") || defaultTarget);
  const outDir = resolve(argValue("--out-dir") || "backups");

  if (!existsSync(target)) {
    throw new Error(`目标数据文件不存在：${target}`);
  }
  mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const ext = isSqliteFile(target) ? "sqlite" : "json";
  const dest = join(outDir, `campus-backup-${stamp}.${ext}`);

  let itemsCount = 0;
  if (isSqliteFile(target)) {
    const mod = getSqliteModule();
    if (!mod) throw new Error("当前 Node.js 运行时不支持 node:sqlite");
    const db = new mod.DatabaseSync(target);
    try {
      const escaped = dest.replace(/'/g, "''");
      db.exec(`VACUUM INTO '${escaped}';`);
    } finally {
      db.close();
    }
    itemsCount = verifySqlite(dest);
  } else {
    copyFileSync(target, dest);
    itemsCount = verifyJson(dest);
  }

  const seedSource = join(dirname(target), "seed-embeddings.json");
  let seedBackup;
  if (existsSync(seedSource)) {
    seedBackup = join(outDir, `seed-embeddings-${stamp}.json`);
    copyFileSync(seedSource, seedBackup);
  }

  console.log(JSON.stringify({
    action: "backup",
    ok: true,
    format: ext,
    backupFile: dest,
    seedBackupFile: seedBackup ?? null,
    itemsCount,
    sha256: sha256(dest),
  }, null, 2));
}

function runRestore() {
  const from = argValue("--from");
  if (!from) throw new Error("请通过 --from 指定需要恢复的备份文件路径");
  const source = resolve(from);
  if (!existsSync(source)) throw new Error(`备份文件不存在：${source}`);

  const defaultTo = isSqliteFile(source)
    ? (process.env.CAMPUS_SQLITE_FILE?.trim() || "data/campus.sqlite")
    : (process.env.CAMPUS_DATA_FILE?.trim() || "data/campus.json");
  const target = resolve(argValue("--to") || defaultTo);

  const itemsCount = isSqliteFile(source) ? verifySqlite(source) : verifyJson(source);
  mkdirSync(dirname(target), { recursive: true });

  let preRestoreBackup = null;
  if (existsSync(target)) {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    preRestoreBackup = `${target}.${stamp}.pre-restore.bak`;
    copyFileSync(target, preRestoreBackup);
  }

  const tempTarget = join(dirname(target), `.restore-${Date.now()}-${basename(target)}`);
  copyFileSync(source, tempTarget);
  renameSync(tempTarget, target);
  // Remove stale WAL/SHM sidecars if restoring a SQLite database offline.
  if (isSqliteFile(target)) {
    for (const suffix of ["-wal", "-shm"]) {
      const sidecar = `${target}${suffix}`;
      if (existsSync(sidecar)) unlinkSync(sidecar);
    }
  }

  console.log(JSON.stringify({
    action: "restore",
    ok: true,
    restoredTo: target,
    preRestoreBackup,
    itemsCount,
    sha256: sha256(target),
  }, null, 2));
}

try {
  const command = process.argv[2] || "backup";
  if (command === "backup") runBackup();
  else if (command === "restore") runRestore();
  else throw new Error("用法：node scripts/db-backup.mjs <backup|restore> [--target ...] [--from ...] [--to ...]");
} catch (error) {
  console.error(`[备份恢复失败] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
