#!/usr/bin/env node
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { preview } from "vite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputDirectory = process.env.FOXIESDECK_VITE_OUT_DIR ?? ".vite-quiz-worker-v19";
const absoluteOutputDirectory = path.resolve(root, outputDirectory);
const temporaryProfile = await fs.mkdtemp(path.join(os.tmpdir(), "foxiesdeck-vite-quiz-smoke-"));
const debugPort = process.env.FOXIESDECK_BROWSER_DEBUG_PORT ?? "9225";
const origin = "http://127.0.0.1:4173";
const appUrl = `${origin}/_vite-poc/`;
const previewServer = await preview({
  configFile: path.join(root, "vite.poc.config.ts"),
  preview: { host: "127.0.0.1", port: 4173, strictPort: true },
});
const browserProcess = spawn(chromium.executablePath(), [
  "--headless=new",
  "--disable-gpu",
  "--no-first-run",
  "--no-default-browser-check",
  `--remote-debugging-port=${debugPort}`,
  `--user-data-dir=${temporaryProfile}`,
  appUrl,
], { stdio: "ignore", windowsHide: true });

async function waitForCdp() {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (browserProcess.exitCode !== null) throw new Error(`Chromium exited early (${browserProcess.exitCode}).`);
    try {
      const response = await fetch(`http://127.0.0.1:${debugPort}/json/version`);
      if (response.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error("Timed out waiting for the isolated Chromium CDP endpoint.");
}

try {
  await fs.access(path.join(absoluteOutputDirectory, "index.html"));
  await waitForCdp();
  process.env.FOXIESDECK_ANDROID_CDP_URL = `http://127.0.0.1:${debugPort}`;
  process.env.FOXIESDECK_ANDROID_TEST_ORIGIN = origin;
  process.env.FOXIESDECK_ANDROID_ALLOW_FULL_RETURNING_USER = "1";
  process.env.FOXIESDECK_ANDROID_QUIZ_REPORT ??= path.join(root, ".android-migration-artifacts", "v19-browser-quiz-smoke.json");
  process.env.FOXIESDECK_ANDROID_QUIZ_SCREENSHOT ??= path.join(root, ".android-migration-artifacts", "v19-browser-quiz-smoke.png");
  await import("./test-vite-migration-android-returning-user.mjs");
} finally {
  browserProcess.kill();
  await new Promise((resolve) => setTimeout(resolve, 250));
  await previewServer.close();
  await fs.rm(temporaryProfile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
