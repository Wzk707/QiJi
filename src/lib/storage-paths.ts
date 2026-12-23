import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

export interface StoragePathConfig {
  mode: "sqlite" | "json";
  file: string;
  jsonImportFile: string;
  seedCacheFile: string;
}

function isSqlitePath(value?: string): boolean {
  return Boolean(value && /\.(?:sqlite|sqlite3|db)$/i.test(value));
}

export function resolveStoragePaths(sqliteAvailable = true): StoragePathConfig {
  const rawDataFile = process.env.CAMPUS_DATA_FILE?.trim();
  const rawSqliteFile = process.env.CAMPUS_SQLITE_FILE?.trim();
  const requestedEngine = process.env.CAMPUS_STORAGE_ENGINE?.trim().toLowerCase();
  const defaultDir = process.env.VERCEL ? join(tmpdir(), "zhixun-campus") : "data";
  // Explicit CAMPUS_STORAGE_ENGINE always takes highest precedence (enabling instant json rollback).
  const wantSqlite = requestedEngine === "json"
    ? false
    : requestedEngine === "sqlite"
      || Boolean(rawSqliteFile)
      || isSqlitePath(rawDataFile);
  const useSqlite = wantSqlite && sqliteAvailable;

  if (useSqlite) {
    const sqliteFile = resolve(rawSqliteFile || (isSqlitePath(rawDataFile) ? rawDataFile! : join(defaultDir, "campus.sqlite")));
    const jsonFallbackFile = resolve(rawDataFile && !isSqlitePath(rawDataFile) ? rawDataFile : join(dirname(sqliteFile), "campus.json"));
    return {
      mode: "sqlite",
      file: sqliteFile,
      jsonImportFile: jsonFallbackFile,
      seedCacheFile: join(dirname(sqliteFile), "seed-embeddings.json"),
    };
  }

  const jsonFile = resolve(/*turbopackIgnore: true*/ rawDataFile || join(defaultDir, "campus.json"));
  return {
    mode: "json",
    file: jsonFile,
    jsonImportFile: jsonFile,
    seedCacheFile: join(dirname(jsonFile), "seed-embeddings.json"),
  };
}

/** Persisted uploads always live next to the active JSON/SQLite data file. */
export function uploadsDirectory(): string {
  return join(dirname(resolveStoragePaths().file), "uploads");
}
