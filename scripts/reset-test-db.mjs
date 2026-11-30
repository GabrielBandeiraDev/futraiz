import { rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
for (const name of ["futraiz.test.db", "futraiz.test.db-wal", "futraiz.test.db-shm"]) {
  rmSync(path.join(root, "data", name), { force: true });
}
console.log("SQLite de teste apagado. O próximo npm run dev cria de novo com admin / futraiz2026.");
