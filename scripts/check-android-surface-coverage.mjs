import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceRoots = [path.join(root, "src", "app", "components"), path.join(root, "src", "components"), path.join(root, "src", "features")];
const catalogPath = path.join(root, "src", "routing", "surface-catalog.json");
const catalog = JSON.parse(await readFile(catalogPath, "utf8"));
const surfaceName = /(?:overlay|dialog|sheet|popover|modal|drawer|menu|panel|tutorial|workbench|card-view|restriction)/i;
const explicit = new Set([
  "src/app/components/mobile-landing-dashboard.tsx",
  "src/app/components/mobile-empty-deck-pointer.tsx",
  "src/app/components/mobile-landing-card-center.tsx",
  "src/app/components/mobile-custom-card-language-picker.tsx",
  "src/components/app-navigation.tsx",
  "src/components/mobile-back-navigation.tsx",
  "src/features/ai-practice/components/ai-practice-character-selection.tsx",
  "src/features/games/components/game-shell.tsx",
  "src/features/games/components/games-list.tsx",
  "src/features/leaderboard/components/leaderboard-page-client.tsx",
  "src/features/leaderboard/components/post-practice-leaderboard-consent-gate.tsx",
  "src/features/missions/components/mission-test-list.tsx",
  "src/features/quiz/components/quiz-station.tsx",
]);

async function findSurfaceFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const result = [];
  for (const entry of entries) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) result.push(...await findSurfaceFiles(absolute));
    else if (entry.isFile() && entry.name.endsWith(".tsx") && !entry.name.endsWith(".test.tsx") && surfaceName.test(entry.name)) result.push(absolute);
  }
  return result;
}

const discovered = new Set(explicit);
for (const sourceRoot of sourceRoots) {
  for (const file of await findSurfaceFiles(sourceRoot)) {
    discovered.add(path.relative(root, file).split(path.sep).join("/"));
  }
}

const entries = catalog.surfaces ?? [];
const declared = new Set(entries.map((entry) => entry.file));
const missing = [...discovered].filter((file) => !declared.has(file)).sort();
const stale = [...declared].filter((file) => !discovered.has(file)).sort();
const duplicates = entries.map((entry) => entry.file).filter((file, index, all) => all.indexOf(file) !== index);
const invalid = entries.filter((entry) => entry.status === "excluded" && !entry.reason?.trim()).map((entry) => entry.file);
const counts = entries.reduce((result, entry) => {
  result[entry.status] = (result[entry.status] ?? 0) + 1;
  return result;
}, {});

console.log(`Interactive source candidates: ${discovered.size}; catalog entries: ${entries.length}; states: ${JSON.stringify(counts)}`);
if (missing.length || stale.length || duplicates.length || invalid.length) {
  if (missing.length) console.error("Uncatalogued interactive candidates:", missing);
  if (stale.length) console.error("Catalog entries no longer discovered:", stale);
  if (duplicates.length) console.error("Duplicate surface entries:", [...new Set(duplicates)]);
  if (invalid.length) console.error("Excluded surfaces need a reason:", invalid);
  process.exitCode = 1;
} else {
  console.log("Surface coverage check passed; all detected interactive modules are classified.");
}
