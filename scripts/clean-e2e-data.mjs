import { rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

const files = [
  "test-e2e.sqlite",
  "test-e2e.sqlite-wal",
  "test-e2e.sqlite-shm",
  "test-e2e.json",
];

for (const name of files) {
  rmSync(fileURLToPath(new URL(`../data/${name}`, import.meta.url)), { force: true });
}
