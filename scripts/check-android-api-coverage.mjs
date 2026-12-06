#!/usr/bin/env node
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const apiRoot = path.join(root, "src", "app", "api");
const mobileRoutePath = path.join(apiRoot, "mobile", "v1", "[...path]", "route.ts");
const mobileHandlers = await readFile(mobileRoutePath, "utf8");

const excludedRoutes = new Map([
  ["developer", "Developer/admin-only API."],
  ["internal", "Server-to-server maintenance API."],
  ["twitter-automation", "Internal Social Content Studio API."],
  ["dialogue-background", "Internal Social Content Studio media endpoint."],
  ["google-play/rtdn", "Google Play server-to-server webhook."],
  ["visual-test-card/random", "Visual test fixture endpoint."],
]);

async function findRouteFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const result = [];
  for (const entry of entries) {
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) result.push(...await findRouteFiles(absolutePath));
    else if (entry.isFile() && entry.name === "route.ts") result.push(absolutePath);
  }
  return result;
}

function getExcludedReason(apiPath) {
  for (const [prefix, reason] of excludedRoutes) {
    if (apiPath === prefix || apiPath.startsWith(`${prefix}/`)) return reason;
  }
  return null;
}

function getMobileKey(apiPath) {
  if (apiPath === "native-auth") return "auth";
  if (apiPath.startsWith("native-entry/")) {
    const endpoint = apiPath.slice("native-entry/".length);
    return endpoint === "leaderboard" ? "native/leaderboard" : endpoint;
  }
  return apiPath;
}

function getExpectedRouteImport(apiPath) {
  if (apiPath === "native-auth") return "@/app/api/native-auth/route";
  if (apiPath.startsWith("native-entry/")) return `@/app/api/${apiPath}/route`;
  return `@/app/api/${apiPath}/route`;
}

const routeFiles = await findRouteFiles(apiRoot);
const missing = [];
const excluded = [];
const covered = [];

for (const routeFile of routeFiles) {
  const relativePath = path.relative(apiRoot, routeFile).split(path.sep).join("/");
  if (relativePath === "mobile/v1/[...path]/route.ts") continue;

  const apiPath = relativePath.slice(0, -"/route.ts".length).replace(/\[\.\.\.path\]/gu, "[...path]");
  const reason = getExcludedReason(apiPath);
  if (reason) {
    excluded.push({ apiPath: `/api/${apiPath}`, reason });
    continue;
  }

  const mobileKey = getMobileKey(apiPath);
  const expectedImport = getExpectedRouteImport(apiPath);
  const escapedKey = mobileKey.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const hasHandlerKey = new RegExp(`(?:["']${escapedKey}["']|${escapedKey})\\s*:\\s*\\{`, "u").test(mobileHandlers);
  if (!hasHandlerKey || !mobileHandlers.includes(expectedImport)) {
    missing.push({ apiPath: `/api/${apiPath}`, mobileKey, expectedImport });
    continue;
  }
  covered.push(`/api/${apiPath}`);
}

console.log(`Next API route files: ${routeFiles.length - 1}; mobile-v1 covered: ${covered.length}; explicitly excluded: ${excluded.length}`);
for (const route of excluded) console.log(`Excluded ${route.apiPath}: ${route.reason}`);

if (missing.length) {
  console.error("Consumer API routes missing a /api/mobile/v1 handler:");
  for (const route of missing) console.error(`- ${route.apiPath} (expected handler key "${route.mobileKey}" importing ${route.expectedImport})`);
  process.exitCode = 1;
} else {
  console.log("API coverage check passed; all consumer route handlers have a versioned mobile mapping.");
}
