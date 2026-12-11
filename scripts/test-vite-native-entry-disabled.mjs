#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const launcherPath = path.join(root, "scripts", "android-template", "LauncherActivity.java");
const source = await fs.readFile(launcherPath, "utf8");

function methodBody(signature) {
  const escaped = signature.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = source.match(new RegExp(`${escaped}\\s*\\{([\\s\\S]*?)\\n\\s*\\}`, "u"));
  assert.ok(match, `Expected LauncherActivity method ${signature} to exist.`);
  return match[1]
    .replace(/\/\*[\s\S]*?\*\//gu, "")
    .replace(/\/\/.*$/gmu, "")
    .trim();
}

assert.equal(
  methodBody("private void showNativeEntrySurface(WebView sharedWebView)"),
  "",
  "The legacy native intro/onboarding/auth/landing presenter must remain a no-op.",
);
assert.match(
  methodBody("private boolean isNativeEntryEnabled()"),
  /^return false;$/u,
  "No runtime flag or persisted state may enable the legacy native entry UI.",
);
assert.doesNotMatch(
  source,
  /\bnew\s+NativeEntryView\s*\(/u,
  "LauncherActivity must not construct the legacy native entry view.",
);

console.log("Legacy native intro/onboarding/auth/landing UI is unreachable; native loading remains separate.");
