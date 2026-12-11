#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import { constants as fsConstants } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE_REPO = path.resolve(process.env.FOXIESDECK_SOURCE_REPO ?? path.join(ROOT, "..", "kartlarladil"));
const SOURCE_ANDROID_PROJECT = path.join(SOURCE_REPO, "com.foxiesdeck");
const VERSION_CODE = process.env.FOXIESDECK_VITE_POC_VERSION_CODE ?? "212";
const VERSION_NAME = process.env.FOXIESDECK_VITE_POC_VERSION_NAME ?? "4.3.98-vite-poc-baseline";
const POC_PACKAGE_SUFFIX = process.env.FOXIESDECK_VITE_POC_PACKAGE_SUFFIX ?? ".vitepocbaseline";
const OUTPUT_DIRECTORY = path.join(os.homedir(), "Downloads");
const ignoredDirectories = new Set([
  ".git",
  ".gradle",
  "build",
  "artifacts",
  "release-backup-before-v179",
]);

function shouldCopy(sourcePath, sourceJavaPackagePath) {
  const relativePath = path.relative(SOURCE_ANDROID_PROJECT, sourcePath);
  if (!relativePath || relativePath.startsWith("..")) return true;
  const segments = relativePath.split(path.sep);
  if (segments.some((segment) => ignoredDirectories.has(segment))) return false;
  if (
    relativePath === sourceJavaPackagePath ||
    relativePath.startsWith(`${sourceJavaPackagePath}${path.sep}`)
  ) {
    return false;
  }
  const generatedMainAssets = path.join("app", "src", "main", "assets");
  if (
    relativePath === generatedMainAssets ||
    relativePath.startsWith(`${generatedMainAssets}${path.sep}`)
  ) {
    // These are stale native-entry assets from earlier Android builds. The
    // Vite PoC packages its own HTML/JS bundle and regenerates PAD media, so
    // retaining this directory duplicates media in the AAB base module.
    return false;
  }
  if (relativePath === path.join("ui-media", "src", "main", "assets")) return false;
  if (relativePath.startsWith(`${path.join("ui-media", "src", "main", "assets")}${path.sep}`)) return false;
  if (relativePath.startsWith(`${path.join("app", "src", "debug", "assets", "ui-media")}${path.sep}`)) return false;
  if (segments.some((segment) => segment === ".keystore-passwords" || segment.startsWith(".recovered-"))) return false;
  if (/\.(?:keystore|jks|apk|aab|idsig)$/i.test(relativePath)) return false;
  return true;
}

function requiredFile(filePath, description) {
  return fs.access(filePath).then(
    () => undefined,
    () => { throw new Error(`${description} is missing at the configured PoC source.`); },
  );
}

async function remapFirebasePackageName(projectDirectory, sourcePackageName, targetPackageName) {
  const configPath = path.join(projectDirectory, "app", "google-services.json");
  const config = JSON.parse(await fs.readFile(configPath, "utf8"));
  const sourceClient = Array.isArray(config.client)
    ? config.client.find((client) =>
      client?.client_info?.android_client_info?.package_name === sourcePackageName)
    : null;
  if (!sourceClient) {
    throw new Error("Firebase config does not contain the canonical FoxiesDeck Android client.");
  }
  sourceClient.client_info.android_client_info.package_name = targetPackageName;
  await fs.writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`, "utf8");
}

function getPocOutputPath() {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  return path.join(OUTPUT_DIRECTORY, `FoxiesDeck-${VERSION_CODE}-Vite-PoC-${stamp}.apk`);
}

async function main() {
  if (!/^\.vitepoc(?:baseline)?$/.test(POC_PACKAGE_SUFFIX)) {
    throw new Error("Vite PoC package suffix must be .vitepoc or .vitepocbaseline.");
  }
  if (!/^\d{1,9}$/.test(VERSION_CODE)) {
    throw new Error("Vite PoC version code must be an integer string.");
  }
  const sourceManifestPath = path.join(SOURCE_ANDROID_PROJECT, "twa-manifest.json");
  const signingPasswordsPath = path.join(SOURCE_ANDROID_PROJECT, ".keystore-passwords");
  const canonicalKeystore = "C:\\Users\\CASPER\\user.keystore";
  const canonicalAlias = "yeiexl";
  const environmentFile = path.join(SOURCE_REPO, ".env.local");

  await Promise.all([
    requiredFile(sourceManifestPath, "Generated Android TWA manifest"),
    requiredFile(signingPasswordsPath, "Ignored local signing credentials"),
    requiredFile(canonicalKeystore, "Canonical Android signing key"),
    requiredFile(path.join(SOURCE_REPO, "public", "AppLogo2.png"), "Canonical Android launcher icon"),
  ]);

  const manifest = JSON.parse(await fs.readFile(sourceManifestPath, "utf8"));
  const sourcePackageId = String(manifest.packageId ?? "");
  const sourceJavaPackagePath = path.join(
    "app",
    "src",
    "main",
    "java",
    ...sourcePackageId.split("."),
  );
  manifest.packageId = `${sourcePackageId}${POC_PACKAGE_SUFFIX}`;
    if (
    path.resolve(manifest.signingKey?.path ?? "") !== path.resolve(canonicalKeystore) ||
    String(manifest.signingKey?.alias ?? "") !== canonicalAlias
  ) {
    throw new Error("The source TWA manifest does not use the required canonical signing key and alias.");
  }

  const temporaryRoot = await fs.mkdtemp(path.join(os.tmpdir(), "foxiesdeck-vite-poc-android-"));
  const temporaryProject = path.join(temporaryRoot, "com.foxiesdeck");
  const temporaryManifestPath = path.join(temporaryProject, "twa-manifest.json");
  const viteBundle = path.join(ROOT, `.vite-android-build-${process.pid}-${Date.now()}`);
  try {
    await fs.access(viteBundle);
    throw new Error("Generated Vite output path already exists; refusing to overwrite it.");
  } catch (error) {
    if (!(error && typeof error === "object" && "code" in error && error.code === "ENOENT")) throw error;
  }
  const outputPath = getPocOutputPath();
  let builtSuccessfully = false;

  try {
    await fs.cp(SOURCE_ANDROID_PROJECT, temporaryProject, {
      recursive: true,
      filter: (sourcePath) => shouldCopy(sourcePath, sourceJavaPackagePath),
    });
    await remapFirebasePackageName(temporaryProject, sourcePackageId, manifest.packageId);
    manifest.appVersionCode = Number(VERSION_CODE);
    manifest.appVersionName = VERSION_NAME;
    await fs.writeFile(temporaryManifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

    const viteEnvironment = {
      ...process.env,
      FOXIESDECK_ENV_DIR: SOURCE_REPO,
      FOXIESDECK_VITE_OUT_DIR: path.relative(ROOT, viteBundle),
      FOXIESDECK_VITE_SOURCE_MAP: process.env.FOXIESDECK_VITE_SOURCE_MAP ?? "1",
      FOXIESDECK_VITE_REACT_PROFILER: process.env.FOXIESDECK_VITE_REACT_PROFILER ?? "1",
      FOXIESDECK_ANDROID_VERSION_CODE: VERSION_CODE,
    };
    console.log("Building the production Vite bundle with the real shared React app...");
    execFileSync(process.execPath, [
      path.join(ROOT, "node_modules", "vite", "bin", "vite.js"),
      "build",
      "--config",
      "vite.poc.config.ts",
    ], {
      cwd: ROOT,
      env: viteEnvironment,
      stdio: "inherit",
    });

    const androidBundle = path.join(temporaryProject, "app", "src", "main", "assets", "foxiesdeck-vite");
    await fs.rm(androidBundle, { recursive: true, force: true });
    await fs.cp(viteBundle, androidBundle, { recursive: true });

    const buildEnvironment = {
      ...process.env,
      TWA_PROJECT_DIR: temporaryProject,
      TWA_KEYSTORE_PASSWORD_FILE: signingPasswordsPath,
      TWA_SKIP_WEB_BUILD: "1",
      FOXIESDECK_ANDROID_VERSION_CODE: VERSION_CODE,
      FOXIESDECK_ANDROID_VERSION_NAME: VERSION_NAME,
      FOXIESDECK_ANDROID_PACKAGE_NAME: manifest.packageId,
      FOXIESDECK_ANDROID_START_URL: `https://${manifest.host}/_vite-poc/`,
      FOXIESDECK_VITE_POC_MODE: "1",
      FOXIESDECK_BUILD_ID: `vite-poc-${VERSION_CODE}`,
      META_ANDROID_ENV_FILE: environmentFile,
    };
    console.log("Building the signed, full-media PoC APK in an isolated temporary Android project...");
    execFileSync(process.execPath, [path.join(ROOT, "scripts", "build-twa.mjs")], {
      cwd: ROOT,
      env: buildEnvironment,
      stdio: "inherit",
    });

    const signedApk = path.join(temporaryProject, "app-release-signed.apk");
    await requiredFile(signedApk, "Signed Vite PoC APK");
    await fs.mkdir(OUTPUT_DIRECTORY, { recursive: true });
    await fs.copyFile(signedApk, outputPath, fsConstants.COPYFILE_EXCL);
    const apkBuffer = await fs.readFile(outputPath);
    console.log(JSON.stringify({
      apkPath: outputPath,
      apkBytes: apkBuffer.byteLength,
      apkSha256: crypto.createHash("sha256").update(apkBuffer).digest("hex"),
      applicationId: manifest.packageId,
      versionCode: Number(VERSION_CODE),
      versionName: VERSION_NAME,
      launchPath: "/_vite-poc/",
      signingKey: "canonical key / yeiexl alias verified (secret not displayed)",
    }, null, 2));
    builtSuccessfully = true;
  } finally {
    if (builtSuccessfully) {
      await fs.rm(viteBundle, { recursive: true, force: true });
      try {
        await fs.rm(temporaryRoot, {
          recursive: true,
          force: true,
          maxRetries: 10,
          retryDelay: 1_000,
        });
      } catch {
        console.warn(`PoC APK is valid; temporary Android build directory remains at ${temporaryRoot}`);
      }
    } else {
      console.error(`PoC build did not complete; isolated diagnostic project retained at ${temporaryRoot}`);
    }
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "PoC APK build failed.");
  process.exitCode = 1;
});
