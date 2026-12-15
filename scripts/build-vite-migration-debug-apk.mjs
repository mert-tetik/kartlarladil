#!/usr/bin/env node
import crypto from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";
import { auditViteOfflinePackage } from "./vite-offline-package-policy.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE_REPO = path.resolve(process.env.FOXIESDECK_SOURCE_REPO ?? path.join(ROOT, "..", "kartlarladil"));
const SOURCE_ANDROID_PROJECT = path.join(SOURCE_REPO, "com.foxiesdeck");
const VERSION_CODE = process.env.FOXIESDECK_MIGRATION_DEBUG_VERSION_CODE ?? "1";
const VERSION_NAME = process.env.FOXIESDECK_MIGRATION_DEBUG_VERSION_NAME ?? "4.4.0-vite-migration-debug";
const ISOLATED_QA_BUILD = process.env.FOXIESDECK_MIGRATION_QA_ISOLATED === "1";
const ignoredDirectories = new Set([".git", ".gradle", "build", "artifacts", "release-backup-before-v179"]);

export function resolveMigrationBuildOptions({
  environment = process.env,
  root = ROOT,
  systemTempDirectory = os.tmpdir(),
} = {}) {
  const packageSuffix = environment.FOXIESDECK_MIGRATION_DEBUG_PACKAGE_SUFFIX ?? ".vitefull";
  if (!/^(?:\.[A-Za-z][A-Za-z0-9_]*)+$/u.test(packageSuffix)) {
    throw new Error("FOXIESDECK_MIGRATION_DEBUG_PACKAGE_SUFFIX must contain dot-prefixed Java package segments.");
  }

  const tempRoot = path.resolve(environment.FOXIESDECK_MIGRATION_TMP_ROOT ?? systemTempDirectory);
  const outputDirectory = path.resolve(
    environment.FOXIESDECK_MIGRATION_OUTPUT_DIR ?? path.join(root, ".android-migration-artifacts"),
  );
  if (outputDirectory === path.parse(outputDirectory).root) {
    throw new Error("FOXIESDECK_MIGRATION_OUTPUT_DIR cannot target a filesystem root.");
  }

  return { packageSuffix, tempRoot, outputDirectory };
}

function isSameOrWithinPath(parentPath, candidatePath) {
  const relativePath = path.relative(path.resolve(parentPath), path.resolve(candidatePath));
  return relativePath === "" || (!relativePath.startsWith("..") && !path.isAbsolute(relativePath));
}

function shouldCopy(sourcePath, sourceJavaPackagePath) {
  const relativePath = path.relative(SOURCE_ANDROID_PROJECT, sourcePath);
  if (!relativePath || relativePath.startsWith("..")) return true;
  const segments = relativePath.split(path.sep);
  if (segments.some((segment) => ignoredDirectories.has(segment))) return false;
  if (relativePath === sourceJavaPackagePath || relativePath.startsWith(`${sourceJavaPackagePath}${path.sep}`)) return false;
  const generatedMainAssets = path.join("app", "src", "main", "assets");
  if (relativePath === generatedMainAssets || relativePath.startsWith(`${generatedMainAssets}${path.sep}`)) return false;
  const uiMediaAssets = path.join("ui-media", "src", "main", "assets");
  if (relativePath === uiMediaAssets || relativePath.startsWith(`${uiMediaAssets}${path.sep}`)) return false;
  if (relativePath.startsWith(`${path.join("app", "src", "debug", "assets", "ui-media")}${path.sep}`)) return false;
  if (segments.some((segment) => segment === ".keystore-passwords" || segment.startsWith(".recovered-"))) return false;
  if (/\.(?:keystore|jks|apk|aab|idsig)$/i.test(relativePath)) return false;
  return true;
}

async function requiredFile(filePath, description) {
  try {
    await fs.access(filePath);
  } catch {
    throw new Error(`${description} is missing at the configured Android project.`);
  }
}

async function validateQuizCatalogAssets(directory, label) {
  const assetDirectory = path.join(directory, "assets");
  const manifestName = (await fs.readdir(assetDirectory))
    .find((name) => /^quiz-worker-catalog-manifest-[a-f0-9]+\.json$/u.test(name));
  if (!manifestName) throw new Error(`${label} is missing the packaged quiz-worker catalog manifest.`);

  const manifest = JSON.parse(await fs.readFile(path.join(assetDirectory, manifestName), "utf8"));
  const assetPaths = [
    manifest.assets?.core,
    ...Object.values(manifest.assets?.translations ?? {}),
    ...Object.values(manifest.assets?.definitions ?? {}),
    ...Object.values(manifest.assets?.examples ?? {}),
  ];
  if (!Number.isSafeInteger(manifest.cardCount) || manifest.cardCount < 1 || assetPaths.some((url) =>
    typeof url !== "string" || !url.startsWith("/_vite-poc/assets/quiz-worker-catalog-") || !url.endsWith(".json.gzbin"))) {
    throw new Error(`${label} has an invalid compressed quiz-worker catalog manifest.`);
  }

  let coreCardCount = 0;
  for (const url of assetPaths) {
    const relativePath = url.slice("/_vite-poc/".length);
    const assetPath = path.resolve(directory, relativePath);
    const relativeToRoot = path.relative(directory, assetPath);
    if (!relativeToRoot || relativeToRoot.startsWith("..") || path.isAbsolute(relativeToRoot)) {
      throw new Error(`${label} contains an unsafe quiz-worker catalog path.`);
    }
    const compressed = await fs.readFile(assetPath).catch(() => null);
    if (!compressed?.byteLength) throw new Error(`${label} is missing compressed quiz-worker asset ${relativePath}.`);
    if (url === manifest.assets.core) {
      const core = JSON.parse(gunzipSync(compressed).toString("utf8"));
      if (!Array.isArray(core)) throw new Error(`${label} core quiz-worker catalog is not an array.`);
      coreCardCount = core.length;
    }
  }
  if (coreCardCount !== manifest.cardCount) {
    throw new Error(`${label} quiz-worker manifest count does not match its core catalog.`);
  }
  return {
    manifest: manifestName,
    compressedAssetCount: assetPaths.length,
    cardCount: coreCardCount,
    assetFiles: assetPaths.map((url) => url.slice("/_vite-poc/".length)),
  };
}

async function validateCardGroupCatalogAssets(directory, label) {
  const assetDirectory = path.join(directory, "assets");
  const manifestPath = path.join(assetDirectory, "card-group-catalog-manifest.json");
  const manifest = JSON.parse(await fs.readFile(manifestPath, "utf8"));
  const languageEntries = Object.entries(manifest.languages ?? {});
  if (manifest.version !== 1 || languageEntries.length !== 14) {
    throw new Error(`${label} has an invalid card-group catalog manifest.`);
  }

  let expectedGroupIds = null;
  let totalCards = 0;
  let compressedBytes = 0;
  const assetFiles = [];
  for (const [language, url] of languageEntries) {
    if (!/^[a-z]{2}(?:-[A-Z]{2})?$/u.test(language)
      || typeof url !== "string"
      || !url.startsWith(`/_vite-poc/assets/card-group-catalog-${language}-`)
      || !/^[a-f0-9]{16}\.json\.gzbin$/u.test(url.slice(`/_vite-poc/assets/card-group-catalog-${language}-`.length))) {
      throw new Error(`${label} contains an invalid ${language} card-group asset URL.`);
    }

    const relativePath = url.slice("/_vite-poc/".length);
    const assetPath = path.resolve(directory, relativePath);
    const relativeToRoot = path.relative(directory, assetPath);
    if (!relativeToRoot || relativeToRoot.startsWith("..") || path.isAbsolute(relativeToRoot)) {
      throw new Error(`${label} contains an unsafe card-group asset path.`);
    }
    const compressed = await fs.readFile(assetPath).catch(() => null);
    if (!compressed?.byteLength) throw new Error(`${label} is missing ${relativePath}.`);
    const catalog = JSON.parse(gunzipSync(compressed).toString("utf8"));
    if (catalog.version !== 1 || catalog.language !== language || !catalog.groups || typeof catalog.groups !== "object") {
      throw new Error(`${label} has invalid card-group catalog data for ${language}.`);
    }

    const groupIds = Object.keys(catalog.groups);
    if (expectedGroupIds === null) expectedGroupIds = groupIds;
    if (groupIds.length !== expectedGroupIds.length || groupIds.some((groupId, index) => groupId !== expectedGroupIds[index])) {
      throw new Error(`${label} group definitions differ between language assets.`);
    }
    for (const cards of Object.values(catalog.groups)) {
      if (!Array.isArray(cards)) throw new Error(`${label} has a malformed card-group entry.`);
      for (const card of cards) {
        if (card?.language !== language || typeof card.id !== "string" || card.id !== card.sourceKey
          || typeof card.term !== "string" || !card.translations || !card.translationMeaningsByLocale) {
          throw new Error(`${label} has an invalid ${language} card entry.`);
        }
      }
      totalCards += cards.length;
    }

    compressedBytes += compressed.byteLength;
    assetFiles.push(relativePath);
  }

  return {
    manifest: "assets/card-group-catalog-manifest.json",
    languageCount: languageEntries.length,
    groupCount: expectedGroupIds?.length ?? 0,
    cardCount: totalCards,
    compressedBytes,
    assetFiles,
  };
}

async function remapFirebasePackageName(projectDirectory, sourcePackageName, targetPackageName) {
  const configPath = path.join(projectDirectory, "app", "google-services.json");
  const config = JSON.parse(await fs.readFile(configPath, "utf8"));
  const client = config.client?.find((entry) =>
    entry?.client_info?.android_client_info?.package_name === sourcePackageName);
  if (!client) throw new Error("Firebase config does not contain the canonical Android package to remap.");
  client.client_info.android_client_info.package_name = targetPackageName;
  await fs.writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`, "utf8");
}

function buildGradle(projectDirectory, environment) {
  return new Promise((resolve, reject) => {
    const command = process.platform === "win32" ? "cmd.exe" : "./gradlew";
    const args = process.platform === "win32"
      ? ["/d", "/s", "/c", "call .\\gradlew.bat assembleDebug --stacktrace"]
      : ["assembleDebug", "--stacktrace"];
    const child = spawn(command, args, { cwd: projectDirectory, env: environment, stdio: "inherit" });
    child.on("error", reject);
    child.on("close", (code) => code === 0
      ? resolve()
      : reject(new Error(`Isolated debug APK build failed with exit code ${code ?? "unknown"}.`)));
  });
}

async function main() {
  if (ISOLATED_QA_BUILD) {
    const isolatedEnvironmentDirectory = path.resolve(process.env.FOXIESDECK_ENV_DIR ?? "");
    if (process.env.NEXT_PUBLIC_SUPABASE_URL !== "https://foxiesdeck.invalid"
      || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY !== "synthetic-only-not-a-real-key"
      || !process.env.FOXIESDECK_ENV_DIR
      || isolatedEnvironmentDirectory === SOURCE_REPO) {
      throw new Error("Isolated QA builds require only the synthetic Supabase URL/key and a non-production env directory.");
    }
  }
  if (!/^\d+$/.test(VERSION_CODE) || Number(VERSION_CODE) < 1 || !Number.isSafeInteger(Number(VERSION_CODE))) {
    throw new Error("FOXIESDECK_MIGRATION_DEBUG_VERSION_CODE must be a positive safe integer.");
  }
  if (!VERSION_NAME.trim() || VERSION_NAME.length > 100) {
    throw new Error("FOXIESDECK_MIGRATION_DEBUG_VERSION_NAME must contain 1–100 characters.");
  }

  const sourceManifestPath = path.join(SOURCE_ANDROID_PROJECT, "twa-manifest.json");
  const sourceManifest = JSON.parse(await fs.readFile(sourceManifestPath, "utf8"));
  const sourcePackageName = String(sourceManifest.packageId ?? "");
  if (!/^[a-zA-Z][\w]*(?:\.[a-zA-Z][\w]*)+$/.test(sourcePackageName)) {
    throw new Error("The source Android application ID is invalid.");
  }
  const { packageSuffix, tempRoot, outputDirectory } = resolveMigrationBuildOptions();
  if (ISOLATED_QA_BUILD && !/\.qa[a-z0-9_]*$/iu.test(packageSuffix)) {
    throw new Error("Isolated QA builds require a dedicated application ID suffix ending in .qa<name>.");
  }
  const targetPackageName = `${sourcePackageName}${packageSuffix}`;
  if (!/^[a-zA-Z][\w]*(?:\.[a-zA-Z][\w]*)+$/.test(targetPackageName)) {
    throw new Error("The isolated migration application ID is invalid.");
  }
  if (isSameOrWithinPath(SOURCE_ANDROID_PROJECT, outputDirectory)) {
    throw new Error("Migration APK output cannot be placed inside the source Android project.");
  }
  const sourceJavaPackagePath = path.join("app", "src", "main", "java", ...sourcePackageName.split("."));
  await Promise.all([
    requiredFile(sourceManifestPath, "Generated Android manifest"),
    requiredFile(path.join(SOURCE_ANDROID_PROJECT, "app", "google-services.json"), "Firebase package configuration"),
    requiredFile(path.join(ROOT, "public", "AppLogo2.png"), "Canonical Android launcher icon"),
  ]);

  await fs.mkdir(tempRoot, { recursive: true });
  const temporaryRoot = await fs.mkdtemp(path.join(tempRoot, "foxiesdeck-vite-migration-debug-"));
  const projectDirectory = path.join(temporaryRoot, "com.foxiesdeck");
  const viteOutput = path.join(ROOT, `.vite-migration-debug-${process.pid}-${Date.now()}`);
  const outputPath = path.join(outputDirectory, `FoxiesDeck-Vite-Migration-Debug-${new Date().toISOString().replace(/[:.]/g, "-")}.apk`);
  let succeeded = false;

  try {
    await fs.cp(SOURCE_ANDROID_PROJECT, projectDirectory, {
      recursive: true,
      filter: (sourcePath) => shouldCopy(sourcePath, sourceJavaPackagePath),
    });
    await remapFirebasePackageName(projectDirectory, sourcePackageName, targetPackageName);

    const viteEnvironment = {
      ...process.env,
      FOXIESDECK_ENV_DIR: process.env.FOXIESDECK_ENV_DIR ?? SOURCE_REPO,
      FOXIESDECK_VITE_OUT_DIR: path.relative(ROOT, viteOutput),
      FOXIESDECK_VITE_SOURCE_MAP: "0",
      FOXIESDECK_VITE_REACT_PROFILER: "0",
      FOXIESDECK_VITE_REPORT_BUNDLE: "1",
      FOXIESDECK_ANDROID_VERSION_CODE: VERSION_CODE,
      FOXIESDECK_ANDROID_QA_ISOLATED: ISOLATED_QA_BUILD ? "1" : "0",
    };
    console.log("Building the optimized local Vite/React UI for the isolated Android debug package...");
    execFileSync(process.execPath, [
      path.join(ROOT, "node_modules", "vite", "bin", "vite.js"),
      "build",
      "--config",
      "vite.poc.config.ts",
    ], { cwd: ROOT, env: viteEnvironment, stdio: "inherit" });

    if (ISOLATED_QA_BUILD) {
      const mockSourcePath = path.join(ROOT, "scripts", "android-template", "qa-network-mock.js");
      const mockAssetPath = path.join(viteOutput, "qa-network-mock.js");
      const indexPath = path.join(viteOutput, "index.html");
      const html = await fs.readFile(indexPath, "utf8");
      if (!html.includes("</head>") || html.includes("qa-network-mock.js")) {
        throw new Error("Could not safely inject the isolated QA network mock into the local Vite document.");
      }
      await fs.copyFile(mockSourcePath, mockAssetPath, fs.constants.COPYFILE_EXCL);
      await fs.writeFile(indexPath, html.replace("</head>", '<script src="/_vite-poc/qa-network-mock.js"></script>\n</head>'), "utf8");

      const viteOutputFiles = await fs.readdir(viteOutput, { recursive: true });
      for (const relativePath of viteOutputFiles) {
        if (!/\.(?:html|js|css|json)$/iu.test(relativePath)) continue;
        const content = await fs.readFile(path.join(viteOutput, relativePath), "utf8");
        if (/https?:\/\/[a-z0-9-]+\.supabase\.co/iu.test(content)) {
          throw new Error("Isolated QA Vite bundle contains a production Supabase host.");
        }
      }
    }

    const androidViteAssets = path.join(projectDirectory, "app", "src", "main", "assets", "foxiesdeck-vite");
    const viteCatalogValidation = await validateQuizCatalogAssets(viteOutput, "Vite build output");
    const viteCardGroupValidation = await validateCardGroupCatalogAssets(viteOutput, "Vite build output");
    await fs.rm(androidViteAssets, { recursive: true, force: true });
    await fs.mkdir(path.dirname(androidViteAssets), { recursive: true });
    await fs.cp(viteOutput, androidViteAssets, { recursive: true });
    const androidCatalogValidation = await validateQuizCatalogAssets(androidViteAssets, "Android asset staging directory");
    const androidCardGroupValidation = await validateCardGroupCatalogAssets(androidViteAssets, "Android asset staging directory");
    if (JSON.stringify(viteCatalogValidation) !== JSON.stringify(androidCatalogValidation)) {
      throw new Error("The packaged quiz-worker catalog changed while copying it into the Android project.");
    }
    if (JSON.stringify(viteCardGroupValidation) !== JSON.stringify(androidCardGroupValidation)) {
      throw new Error("The packaged card-group catalog changed while copying it into the Android project.");
    }
    console.log(`[android-vite-assets] ${JSON.stringify({
      manifest: androidCatalogValidation.manifest,
      compressedAssetCount: androidCatalogValidation.compressedAssetCount,
      cardCount: androidCatalogValidation.cardCount,
      cardGroups: androidCardGroupValidation,
    })}`);

    const buildEnvironment = {
      ...process.env,
      TWA_PROJECT_DIR: projectDirectory,
      FOXIESDECK_ANDROID_PACKAGE_NAME: targetPackageName,
      FOXIESDECK_ANDROID_VERSION_CODE: VERSION_CODE,
      FOXIESDECK_ANDROID_VERSION_NAME: VERSION_NAME,
      FOXIESDECK_ANDROID_START_URL: "https://www.foxiesdeck.com/_vite-poc/",
      FOXIESDECK_VITE_POC_MODE: "1",
      FOXIESDECK_ANDROID_QA_ISOLATED: ISOLATED_QA_BUILD ? "1" : "0",
      FOXIESDECK_ANDROID_NATIVE_ANALYTICS_ENABLED: "0",
      FOXIESDECK_BUILD_ID: "android-vite-migration-debug",
      META_ANDROID_ENV_FILE: path.join(temporaryRoot, "meta-disabled.env"),
      META_APP_ID: "",
      META_CLIENT_TOKEN: "",
    };

    const { patchGeneratedAndroidProject } = await import("./patch-generated-android.mjs");
    const { generateLauncherIcons } = await import("./generate-launcher-icons.mjs");
    const { prepareHybridMedia } = await import("./prepare-hybrid-android.mjs");
    const savedEnvironment = new Map(Object.keys(buildEnvironment).map((key) => [key, process.env[key]]));
    try {
      for (const [key, value] of Object.entries(buildEnvironment)) process.env[key] = value;
      await patchGeneratedAndroidProject(projectDirectory);
      await generateLauncherIcons(projectDirectory);
      await prepareHybridMedia(projectDirectory);
    } finally {
      for (const [key, value] of savedEnvironment) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }

    console.log("Building an isolated Gradle debug APK (no production keystore or real analytics enabled)...");
    await buildGradle(projectDirectory, buildEnvironment);
    const builtApk = path.join(projectDirectory, "app", "build", "outputs", "apk", "debug", "app-debug.apk");
    await requiredFile(builtApk, "Gradle debug APK");
    if (ISOLATED_QA_BUILD) {
      const mergedManifestCandidates = [
        path.join(projectDirectory, "app", "build", "intermediates", "merged_manifests", "debug", "processDebugManifest", "AndroidManifest.xml"),
        path.join(projectDirectory, "app", "build", "intermediates", "merged_manifest", "debug", "processDebugManifest", "AndroidManifest.xml"),
      ];
      let mergedManifest = null;
      for (const candidate of mergedManifestCandidates) {
        mergedManifest = await fs.readFile(candidate, "utf8").catch(() => null);
        if (mergedManifest !== null) break;
      }
      if (mergedManifest === null) {
        throw new Error("Could not locate the merged debug manifest to verify QA network isolation.");
      }
      const forbiddenPermissions = [
        "android.permission.INTERNET",
        "android.permission.ACCESS_NETWORK_STATE",
        "android.permission.RECORD_AUDIO",
        "android.permission.POST_NOTIFICATIONS",
        "android.permission.CAMERA",
        "android.permission.READ_EXTERNAL_STORAGE",
        "android.permission.WRITE_EXTERNAL_STORAGE",
        "android.permission.READ_MEDIA_AUDIO",
        "android.permission.READ_MEDIA_IMAGES",
        "android.permission.READ_MEDIA_VIDEO",
        "android.permission.READ_MEDIA_VISUAL_USER_SELECTED",
        "android.permission.ACCESS_MEDIA_LOCATION",
        "android.permission.MANAGE_EXTERNAL_STORAGE",
        "com.android.vending.BILLING",
      ];
      const undeclaredPermission = forbiddenPermissions.find((permission) =>
        new RegExp(`android:name=["']${permission.replaceAll(".", "\\.")}["']`, "u").test(mergedManifest));
      if (undeclaredPermission) {
        throw new Error(`The isolated QA APK still declares a prohibited permission: ${undeclaredPermission}.`);
      }
    }
    const apkEntries = execFileSync("jar", ["tf", builtApk], { encoding: "utf8" }).split(/\r?\n/u);
    const offlinePackageAudit = auditViteOfflinePackage(apkEntries);
    if (offlinePackageAudit.forbiddenLegacyUiAssets.length > 0) {
      throw new Error(
        `The Vite APK contains legacy offline UI assets: ${offlinePackageAudit.forbiddenLegacyUiAssets.join(", ")}`,
      );
    }
    if (!offlinePackageAudit.hasCardDesignStylesheet) {
      throw new Error("The Vite APK omitted the shared card-design stylesheet.");
    }
    const expectedApkAssets = [
      `assets/foxiesdeck-vite/assets/${viteCatalogValidation.manifest}`,
      ...viteCatalogValidation.assetFiles.map((assetFile) => `assets/foxiesdeck-vite/${assetFile}`),
    ];
    const missingApkAssets = expectedApkAssets.filter((entry) => !apkEntries.includes(entry));
    if (missingApkAssets.length > 0) {
      throw new Error(`The Android APK omitted packaged quiz-worker assets: ${missingApkAssets.join(", ")}`);
    }
    if (ISOLATED_QA_BUILD && !apkEntries.includes("assets/foxiesdeck-vite/qa-network-mock.js")) {
      throw new Error("The isolated QA APK omitted its synthetic network mock.");
    }
    await fs.mkdir(outputDirectory, { recursive: true });
    await fs.copyFile(builtApk, outputPath, fs.constants.COPYFILE_EXCL);
    const apkBytes = await fs.readFile(outputPath);
    console.log(JSON.stringify({
      apkPath: outputPath,
      apkBytes: apkBytes.byteLength,
      apkSha256: crypto.createHash("sha256").update(apkBytes).digest("hex"),
      applicationId: targetPackageName,
      versionCode: Number(VERSION_CODE),
      versionName: VERSION_NAME,
      launchPath: "/_vite-poc/",
      offlineUi: "legacy offline screen, note-conversion UI, and slow-connection UI excluded; shared card CSS retained",
      signing: "isolated Gradle debug key; production keystore not accessed",
      nativeAnalytics: "disabled for the isolated migration build",
      networkIsolation: ISOLATED_QA_BUILD
        ? "merged manifest verified without INTERNET or ACCESS_NETWORK_STATE; synthetic API mock is packaged"
        : "standard Vite migration debug behavior",
    }, null, 2));
    succeeded = true;
  } finally {
    try {
      await fs.rm(viteOutput, { recursive: true, force: true });
    } catch {
      // Preserve a diagnostic output if the filesystem prevents cleanup.
    }
    if (succeeded) {
      try {
        await fs.rm(temporaryRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 1_000 });
      } catch {
        console.warn(`The APK is valid; isolated build files remain at ${temporaryRoot}`);
      }
    } else {
      console.error(`Debug build failed; isolated diagnostics remain at ${temporaryRoot}`);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : "Isolated Android Vite build failed.");
    process.exitCode = 1;
  });
}
