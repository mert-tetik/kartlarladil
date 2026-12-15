import { afterEach, describe, expect, it } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { copyOfflineShellAssets } from "./android-offline-assets.mjs";
import { auditViteOfflinePackage } from "./vite-offline-package-policy.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const temporaryDirectories = new Set();

async function createTemporaryAndroidProject() {
  const project = await fs.mkdtemp(path.join(os.tmpdir(), "foxiesdeck-vite-offline-assets-"));
  temporaryDirectories.add(project);
  return project;
}

afterEach(async () => {
  await Promise.all([...temporaryDirectories].map((directory) => fs.rm(directory, { recursive: true, force: true })));
  temporaryDirectories.clear();
});

describe("Vite Android offline UI packaging policy", () => {
  it("keeps only the shared card stylesheet and removes stale legacy offline UI assets", async () => {
    const project = await createTemporaryAndroidProject();
    const destination = path.join(project, "app", "src", "main", "assets", "foxiesdeck-offline");
    const source = path.join(ROOT, "public", "offline-shell");
    await fs.mkdir(destination, { recursive: true });

    for (const filename of ["index.html", "offline-shell.js", "card-renderer.js", "foxies-mark.webp", "super-water.ttf"]) {
      await fs.copyFile(path.join(source, filename), path.join(destination, filename));
    }

    await copyOfflineShellAssets(project, { vitePocMode: true });

    expect(await fs.readdir(destination)).toEqual(["card-design.css"]);
    expect(await fs.readFile(path.join(destination, "card-design.css")))
      .toEqual(await fs.readFile(path.join(source, "card-design.css")));
  });

  it("detects legacy offline UI files in both APK and AAB archive paths", () => {
    expect(auditViteOfflinePackage([
      "assets/foxiesdeck-offline/card-design.css",
      "assets/foxiesdeck-offline/index.html",
      "base/assets/foxiesdeck-offline/offline-shell.js",
    ])).toEqual({
      forbiddenLegacyUiAssets: [
        "assets/foxiesdeck-offline/index.html",
        "base/assets/foxiesdeck-offline/offline-shell.js",
      ],
      hasCardDesignStylesheet: true,
    });
  });

  it("rejects Vite packages missing card rendering CSS", () => {
    expect(auditViteOfflinePackage(["assets/foxiesdeck-vite/index.html"])).toEqual({
      forbiddenLegacyUiAssets: [],
      hasCardDesignStylesheet: false,
    });
  });

  it("keeps native Vite navigation on the local landing instead of the legacy offline screen", async () => {
    const localMediaClient = await fs.readFile(
      path.join(ROOT, "scripts", "android-template", "LocalMediaWebViewClient.java"),
      "utf8",
    );
    const launcher = await fs.readFile(
      path.join(ROOT, "scripts", "android-template", "LauncherActivity.java"),
      "utf8",
    );
    const errorHandlerStart = localMediaClient.indexOf("public void onReceivedError(");
    const errorHandlerEnd = localMediaClient.indexOf("@Override", errorHandlerStart + 1);
    const errorHandler = localMediaClient.slice(errorHandlerStart, errorHandlerEnd);

    expect(errorHandler).toMatch(/if\s*\(!isVitePocMode\(\)\s*&&\s*request\s*!=\s*null/u);
    expect(localMediaClient).toContain('if ("/~offline".equals(path) || "/~offline/".equals(path)) {');
    expect(localMediaClient).toContain('Uri localLanding = uri.buildUpon().path("/_vite-poc/").build();');
    expect(localMediaClient).toContain('if (isVitePocMode()\n                && !"/offline-shell/card-design.css".equals(path))');
    expect(launcher).toContain('if ("/~offline".equals(path) || "/~offline/".equals(path)) {\n                path = "/_vite-poc/";');
  });
});
