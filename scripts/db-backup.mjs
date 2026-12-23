import { createHash } from "node:crypto";
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";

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

function vacuumBackupSqlite(sourcePath, destPath) {
  const mod = getSqliteModule();
  if (!mod) throw new Error("当前 Node.js 运行时不支持 node:sqlite");
  mkdirSync(dirname(destPath), { recursive: true });
  const db = new mod.DatabaseSync(sourcePath);
  try {
    db.exec("PRAGMA busy_timeout = 5000;");
    const escaped = destPath.replace(/'/g, "''");
    // VACUUM INTO creates a self-contained snapshot that merges all committed WAL frames.
    db.exec(`VACUUM INTO '${escaped}';`);
  } finally {
    db.close();
  }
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

function countFiles(dir) {
  try {
    return readdirSync(dir, { withFileTypes: true })
      .reduce((sum, entry) => sum + (entry.isDirectory() ? countFiles(join(dir, entry.name)) : 1), 0);
  } catch {
    return 0;
  }
}

function verifyJson(filePath) {
  const parsed = JSON.parse(readFileSync(filePath, "utf8"));
  if (parsed?.version !== 1 || !Array.isArray(parsed.items) || !Array.isArray(parsed.claims)) {
    throw new Error("JSON 备份结构无效");
  }
  return parsed.items.length;
}

// Match the active store's configuration; a leftover SQLite file is not evidence
// that the service is still using SQLite after an explicit JSON rollback.
function configuredTarget() {
  const engine = process.env.CAMPUS_STORAGE_ENGINE?.trim().toLowerCase();
  const dataFile = process.env.CAMPUS_DATA_FILE?.trim();
  const sqliteFile = process.env.CAMPUS_SQLITE_FILE?.trim();
  const defaultDir = process.env.VERCEL ? join(tmpdir(), "zhixun-campus") : "data";
  const useSqlite = engine !== "json"
    && (engine === "sqlite" || Boolean(sqliteFile) || Boolean(dataFile && isSqliteFile(dataFile)))
    && Boolean(getSqliteModule());
  return useSqlite
    ? { path: sqliteFile || (dataFile && isSqliteFile(dataFile) ? dataFile : join(defaultDir, "campus.sqlite")), sqlite: true }
    : { path: dataFile || join(defaultDir, "campus.json"), sqlite: false };
}

function runBackup() {
  const configured = configuredTarget();
  const explicitTarget = argValue("--target");
  const target = resolve(explicitTarget || configured.path);
  const sqlite = explicitTarget ? isSqliteFile(explicitTarget) : configured.sqlite;
  const outDir = resolve(argValue("--out-dir") || "backups");

  if (!existsSync(target)) {
    throw new Error(`目标数据文件不存在：${target}`);
  }
  mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const ext = sqlite ? "sqlite" : "json";
  const dest = join(outDir, `campus-backup-${stamp}.${ext}`);

  let itemsCount = 0;
  if (sqlite) {
    vacuumBackupSqlite(target, dest);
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

  // Uploaded images live next to the active database file under uploads/.
  const uploadsSource = join(dirname(target), "uploads");
  let uploadsBackup = null;
  let uploadsCount = 0;
  if (existsSync(uploadsSource)) {
    uploadsBackup = join(outDir, `uploads-${stamp}`);
    cpSync(uploadsSource, uploadsBackup, { recursive: true });
    uploadsCount = countFiles(uploadsBackup);
  }

  console.log(JSON.stringify({
    action: "backup",
    ok: true,
    format: ext,
    backupFile: dest,
    seedBackupFile: seedBackup ?? null,
    uploadsBackupDir: uploadsBackup,
    uploadsCount,
    itemsCount,
    sha256: sha256(dest),
  }, null, 2));
}

function runRestore() {
  if (!process.argv.includes("--offline-confirmed")) {
    throw new Error("恢复前请先停止服务和所有数据库访问，再添加 --offline-confirmed；此参数不会自动检查其他进程");
  }
  const from = argValue("--from");
  if (!from) throw new Error("请通过 --from 指定需要恢复的备份文件路径");
  const source = resolve(from);
  if (!existsSync(source)) throw new Error(`备份文件不存在：${source}`);

  const defaultTo = isSqliteFile(source)
    ? (process.env.CAMPUS_SQLITE_FILE?.trim() || "data/campus.sqlite")
    : (process.env.CAMPUS_DATA_FILE?.trim() || "data/campus.json");
  const target = resolve(argValue("--to") || defaultTo);
  const sqlite = isSqliteFile(source);
  if ((sqlite && /\.json$/i.test(target)) || (!sqlite && isSqliteFile(target))) {
    throw new Error("备份文件和恢复目标的格式必须一致");
  }

  const itemsCount = sqlite ? verifySqlite(source) : verifyJson(source);
  mkdirSync(dirname(target), { recursive: true });

  let preRestoreBackup = null;
  let preRestoreItemsCount = null;
  if (existsSync(target)) {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    preRestoreBackup = `${target}.${stamp}.pre-restore.bak`;
    if (sqlite) {
      // Merge uncheckpointed WAL frames via VACUUM INTO before replacing the target file.
      vacuumBackupSqlite(target, preRestoreBackup);
      preRestoreItemsCount = verifySqlite(preRestoreBackup);
    } else {
      copyFileSync(target, preRestoreBackup);
      preRestoreItemsCount = verifyJson(preRestoreBackup);
    }
  }

  const tempTarget = join(dirname(target), `.restore-${Date.now()}-${basename(target)}`);
  copyFileSync(source, tempTarget);
  renameSync(tempTarget, target);
  // Remove stale WAL/SHM sidecars when restoring a SQLite database offline, then re-verify restored file.
  if (sqlite) {
    for (const suffix of ["-wal", "-shm"]) {
      const sidecar = `${target}${suffix}`;
      if (existsSync(sidecar)) unlinkSync(sidecar);
    }
    verifySqlite(target);
  } else {
    verifyJson(target);
  }

  console.log(JSON.stringify({
    action: "restore",
    ok: true,
    restoredTo: target,
    preRestoreBackup,
    preRestoreItemsCount,
    itemsCount,
    sha256: sha256(target),
  }, null, 2));
}

try {
  const command = process.argv[2] || "backup";
  if (command === "backup") runBackup();
  else if (command === "restore") runRestore();
  else throw new Error("用法：node scripts/db-backup.mjs <backup|restore> [--target ...] [--from ...] [--to ...] [--offline-confirmed]");
} catch (error) {
  console.error(`[备份恢复失败] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
