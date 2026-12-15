import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { VITE_LEGACY_OFFLINE_UI_ASSETS } from "./vite-offline-package-policy.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OFFLINE_SHELL_SOURCE = path.join(ROOT, "public", "offline-shell");

export async function copyOfflineShellAssets(projectDir, { vitePocMode = false } = {}) {
  const destination = path.join(projectDir, "app", "src", "main", "assets", "foxiesdeck-offline");
  await fs.mkdir(destination, { recursive: true });

  if (vitePocMode) {
    for (const legacyAsset of VITE_LEGACY_OFFLINE_UI_ASSETS) {
      await fs.rm(path.join(destination, legacyAsset), { force: true });
    }
    await fs.copyFile(
      path.join(OFFLINE_SHELL_SOURCE, "card-design.css"),
      path.join(destination, "card-design.css"),
    );

    const packagedNames = await fs.readdir(destination);
    const unexpectedAssets = packagedNames.filter((name) => name !== "card-design.css");
    if (unexpectedAssets.length > 0) {
      throw new Error(
        `Vite Android build found unexpected legacy offline assets: ${unexpectedAssets.join(", ")}`,
      );
    }
  } else {
    await fs.cp(OFFLINE_SHELL_SOURCE, destination, { recursive: true, force: true });
  }

  const requiredFiles = vitePocMode
    ? ["card-design.css"]
    : ["index.html", "offline-shell.js", "card-renderer.js", "card-design.css", "super-water.ttf"];
  for (const requiredFile of requiredFiles) {
    const source = await fs.readFile(path.join(OFFLINE_SHELL_SOURCE, requiredFile));
    const packaged = await fs.readFile(path.join(destination, requiredFile));
    if (!source.equals(packaged)) {
      throw new Error(`The packaged Android offline asset is stale or incomplete: ${requiredFile}`);
    }
  }
}
