import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appRoot = path.join(root, "src", "app");
const catalogPath = path.join(root, "src", "routing", "route-catalog.json");
const catalog = JSON.parse(await readFile(catalogPath, "utf8"));
const viteRouterSource = await readFile(path.join(root, "vite-poc", "router.tsx"), "utf8");

function readQuotedPaths(source, declarationPattern) {
  const declaration = source.match(declarationPattern)?.[1] ?? "";
  return new Set([...declaration.matchAll(/["']([^"']+)["']/g)].map((match) => match[1]));
}

const loaderPaths = readQuotedPaths(
  viteRouterSource,
  /const MIGRATED_ROUTE_LOADERS:[\s\S]*?=\s*\{([\s\S]*?)\n\};/,
);
const entryPaths = readQuotedPaths(
  viteRouterSource,
  /const AUTH_GATEWAY_PATHS\s*=\s*new Set\(\[([\s\S]*?)\]\);/,
);
const implementedPaths = new Set(["/", ...loaderPaths, ...entryPaths]);

function normalizeAppRoute(relativeDirectory) {
  const segments = relativeDirectory.split(path.sep).filter(Boolean).flatMap((segment) => {
    if (segment.startsWith("@")) return [];
    if (segment.startsWith("(") && segment.includes(")")) {
      const visibleSegment = segment.slice(segment.indexOf(")") + 1);
      return visibleSegment ? [visibleSegment] : [];
    }
    return [segment];
  });
  return segments.length === 0 ? "/" : `/${segments.join("/")}`;
}

async function findPages(directory, relativeDirectory = "") {
  const entries = await readdir(directory, { withFileTypes: true });
  const pages = [];
  for (const entry of entries) {
    if (entry.isDirectory()) {
      pages.push(...await findPages(path.join(directory, entry.name), path.join(relativeDirectory, entry.name)));
    } else if (entry.isFile() && entry.name === "page.tsx") {
      pages.push(normalizeAppRoute(relativeDirectory));
    }
  }
  return pages;
}

const actualRoutes = await findPages(appRoot);
const actual = new Set(actualRoutes);
const declaredRoutes = catalog.routes ?? [];
const declared = new Set(declaredRoutes.map((route) => route.path));
const duplicates = declaredRoutes.map((route) => route.path).filter((route, index, all) => all.indexOf(route) !== index);
const missing = [...actual].filter((route) => !declared.has(route)).sort();
const stale = [...declared].filter((route) => !actual.has(route)).sort();
const invalidExclusions = declaredRoutes
  .filter((route) => route.status === "excluded" && !route.reason?.trim())
  .map((route) => route.path);
const invalidStatuses = declaredRoutes
  .filter((route) => !["pending", "review", "excluded", "verified"].includes(route.status))
  .map((route) => `${route.path} (${route.status})`);
const verifiedWithoutImplementation = declaredRoutes
  .filter((route) => route.status === "verified" && !implementedPaths.has(route.path))
  .map((route) => route.path);
const pendingImplementation = declaredRoutes
  .filter((route) => route.status !== "excluded" && !implementedPaths.has(route.path))
  .map((route) => route.path);

const statusCounts = declaredRoutes.reduce((counts, route) => {
  counts[route.status] = (counts[route.status] ?? 0) + 1;
  return counts;
}, {});

console.log(`Next.js pages: ${actual.size}; catalog entries: ${declaredRoutes.length}`);
console.log(`Route states: ${JSON.stringify(statusCounts)}`);
console.log(`Vite routes wired: ${declaredRoutes.filter((route) => implementedPaths.has(route.path) && route.status !== "excluded").length}; pending route wiring: ${pendingImplementation.length}`);

if (duplicates.length || missing.length || stale.length || invalidExclusions.length || invalidStatuses.length || verifiedWithoutImplementation.length) {
  if (duplicates.length) console.error("Duplicate catalog paths:", [...new Set(duplicates)]);
  if (missing.length) console.error("Uncatalogued Next.js pages:", missing);
  if (stale.length) console.error("Catalog paths without page.tsx:", stale);
  if (invalidExclusions.length) console.error("Excluded routes need a reason:", invalidExclusions);
  if (invalidStatuses.length) console.error("Invalid migration status:", invalidStatuses);
  if (verifiedWithoutImplementation.length) console.error("Verified routes missing a Vite route implementation:", verifiedWithoutImplementation);
  process.exitCode = 1;
} else {
  console.log("Route coverage check passed; new Next.js pages must be classified before migration can be considered complete.");
}
