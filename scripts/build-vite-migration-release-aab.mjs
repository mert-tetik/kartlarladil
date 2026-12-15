#!/usr/bin/env node
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { constants as fsConstants } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { auditStandaloneApkMedia } from "./prepare-hybrid-android.mjs";
import { auditViteOfflinePackage } from "./vite-offline-package-policy.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CANONICAL_KEYSTORE = path.resolve("C:/Users/CASPER/user.keystore");
const CANONICAL_ALIAS = "yeiexl";
const OMIT_DIRECTORIES = new Set([
  ".git",
  ".gradle",
  "build",
  "artifacts",
  "release-backup-before-v179",
]);

export function bumpPatchVersion(versionName) {
  const match = /^(.*\.)(\d+)$/u.exec(versionName.trim());
  if (!match) throw new Error("Release versionName must end with a numeric patch component.");
  const patch = Number(match[2]);
  if (!Number.isSafeInteger(patch) || patch >= 999_999) {
    throw new Error("Release versionName patch component is out of range.");
  }
  return `${match[1]}${patch + 1}`;
}

export function resolveReleaseVersion({ manifest, gradleText, environment = process.env }) {
  const manifestCode = Number(manifest.appVersionCode);
  const gradleCode = Number(gradleText.match(/versionCode\s+(\d+)/u)?.[1] ?? 0);
  if (!Number.isSafeInteger(manifestCode) || manifestCode < 1 || !Number.isSafeInteger(gradleCode)) {
    throw new Error("Could not read valid current Android version codes.");
  }

  const previousMaximum = Math.max(manifestCode, gradleCode);
  const requestedCode = environment.FOXIESDECK_VITE_RELEASE_VERSION_CODE;
  const versionCode = requestedCode === undefined ? previousMaximum + 1 : Number(requestedCode);
  if (!Number.isSafeInteger(versionCode) || versionCode <= previousMaximum || versionCode > 2_100_000_000) {
    throw new Error(`Release versionCode must be greater than the current version (${previousMaximum}).`);
  }

  const versionName = environment.FOXIESDECK_VITE_RELEASE_VERSION_NAME
    ?? bumpPatchVersion(String(manifest.appVersionName ?? ""));
  if (!/^[0-9]+(?:\.[0-9]+){1,3}(?:[-+][A-Za-z0-9.-]+)?$/u.test(versionName) || versionName.length > 100) {
    throw new Error("Release versionName must be a valid dotted numeric version, optionally with a suffix.");
  }
  return { versionCode, versionName, previousMaximum };
}

function isFileAvailable(filePath) {
  return fs.access(filePath).then(() => true, () => false);
}

function shouldCopyAndroidSource(sourcePath, androidProject, javaPackagePath) {
  const relativePath = path.relative(androidProject, sourcePath);
  if (!relativePath || relativePath.startsWith("..")) return true;
  const segments = relativePath.split(path.sep);
  if (segments.some((segment) => OMIT_DIRECTORIES.has(segment))) return false;
  if (relativePath === javaPackagePath || relativePath.startsWith(`${javaPackagePath}${path.sep}`)) return false;
  for (const assetsPath of [path.join("app", "src", "main", "assets"), path.join("ui-media", "src", "main", "assets")]) {
    if (relativePath === assetsPath || relativePath.startsWith(`${assetsPath}${path.sep}`)) return false;
  }
  if (relativePath.startsWith(path.join("app", "src", "debug", "assets", "ui-media") + path.sep)) return false;
  if (segments.some((segment) => segment === ".keystore-passwords" || segment.startsWith(".recovered-"))) return false;
  return !/\.(?:keystore|jks|apk|aab|idsig)$/iu.test(relativePath);
}

function requireInside(parent, candidate, label) {
  const relative = path.relative(path.resolve(parent), path.resolve(candidate));
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`${label} must be a dedicated child directory of the migration workspace.`);
  }
}

async function ensureAbsent(filePath, label) {
  if (await isFileAvailable(filePath)) throw new Error(`${label} already exists; refusing to overwrite it: ${filePath}`);
}

export function containsQaMockPayload(contents) {
  return contents.includes("synthetic-only-not-a-real-key")
    || /(?:supabaseUrl|supabase_url|url)\s*[:=]\s*["'`]https:\/\/foxiesdeck\.invalid(?:\/|["'`])/iu.test(contents)
    || /(?:fetch|createClient)\s*\(\s*["'`]https:\/\/foxiesdeck\.invalid(?:\/|["'`])/iu.test(contents);
}

function buildHasQaMock(viteOutput) {
  return fs.readdir(viteOutput, { recursive: true }).then(async (files) => {
    if (files.some((file) => String(file).includes("qa-network-mock"))) return true;
    for (const file of files) {
      if (!/\.(?:html|js|css|json)$/iu.test(String(file))) continue;
      const contents = await fs.readFile(path.join(viteOutput, String(file)), "utf8");
      if (containsQaMockPayload(contents)) return true;
    }
    return false;
  });
}

async function main() {
  const sourceRepo = path.resolve(process.env.FOXIESDECK_SOURCE_REPO ?? ROOT);
  const sourceAndroidProject = path.join(sourceRepo, "com.foxiesdeck");
  const manifestPath = path.join(sourceAndroidProject, "twa-manifest.json");
  const gradlePath = path.join(sourceAndroidProject, "app", "build.gradle");
  const passwordFile = path.join(sourceAndroidProject, ".keystore-passwords");
  const googleServicesFile = path.join(sourceAndroidProject, "app", "google-services.json");
  const manifestExists = await isFileAvailable(manifestPath);
  if (!manifestExists) {
    throw new Error("Generated Android source is missing; set FOXIESDECK_SOURCE_REPO to the repository containing com.foxiesdeck.");
  }
  for (const [filePath, label] of [
    [gradlePath, "Generated Android Gradle project"],
    [passwordFile, "Ignored canonical signing credentials"],
    [googleServicesFile, "Firebase Android configuration"],
    [CANONICAL_KEYSTORE, "Canonical Android signing key"],
    [path.join(ROOT, "public", "AppLogo2.png"), "Canonical Android launcher icon"],
  ]) {
    if (!(await isFileAvailable(filePath))) throw new Error(`${label} is missing at its required path.`);
  }

  const sourceManifest = JSON.parse(await fs.readFile(manifestPath, "utf8"));
  const packageName = String(sourceManifest.packageId ?? "");
  if (!/^[A-Za-z][\w]*(?:\.[A-Za-z][\w]*)+$/u.test(packageName)) {
    throw new Error("Generated Android manifest has an invalid production package ID.");
  }
  if (path.resolve(String(sourceManifest.signingKey?.path ?? "")) !== CANONICAL_KEYSTORE
      || String(sourceManifest.signingKey?.alias ?? "") !== CANONICAL_ALIAS) {
    throw new Error("Production release metadata must use C:\\Users\\CASPER\\user.keystore with alias yeiexl.");
  }

  const gradleText = await fs.readFile(gradlePath, "utf8");
  const releaseVersion = resolveReleaseVersion({ manifest: sourceManifest, gradleText });
  const outputDirectory = path.resolve(
    process.env.FOXIESDECK_MIGRATION_OUTPUT_DIR ?? path.join(ROOT, ".android-migration-artifacts"),
  );
  const tempRoot = path.resolve(
    process.env.FOXIESDECK_MIGRATION_TMP_ROOT ?? path.join(ROOT, ".android-migration-tmp"),
  );
  requireInside(ROOT, outputDirectory, "Release artifact directory");
  requireInside(ROOT, tempRoot, "Android temporary build directory");

  await fs.mkdir(tempRoot, { recursive: true });
  const tempProjectRoot = await fs.mkdtemp(path.join(tempRoot, "vite-release-"));
  const tempProject = path.join(tempProjectRoot, "com.foxiesdeck");
  const javaPackagePath = path.join("app", "src", "main", "java", ...packageName.split("."));
  const viteOutput = path.join(ROOT, `.vite-release-${process.pid}-${Date.now()}`);
  const outputAab = path.join(outputDirectory, `FoxiesDeck-${releaseVersion.versionName}-vite.aab`);
  const outputApk = path.join(outputDirectory, `FoxiesDeck-${releaseVersion.versionName}-vite.apk`);
  await ensureAbsent(viteOutput, "Vite staging directory");
  await ensureAbsent(outputAab, "Release AAB output");
  await ensureAbsent(outputApk, "Standalone release APK output");
  let completed = false;

  try {
    await fs.cp(sourceAndroidProject, tempProject, {
      recursive: true,
      filter: (sourcePath) => shouldCopyAndroidSource(sourcePath, sourceAndroidProject, javaPackagePath),
    });

    const manifest = {
      ...sourceManifest,
      appVersionCode: releaseVersion.versionCode,
      appVersionName: releaseVersion.versionName,
    };
    await fs.writeFile(path.join(tempProject, "twa-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

    const viteEnvironment = {
      ...process.env,
      TEMP: tempRoot,
      TMP: tempRoot,
      TMPDIR: tempRoot,
      FOXIESDECK_ENV_DIR: sourceRepo,
      FOXIESDECK_VITE_OUT_DIR: path.relative(ROOT, viteOutput),
      FOXIESDECK_VITE_SOURCE_MAP: "0",
      FOXIESDECK_VITE_REACT_PROFILER: "0",
      FOXIESDECK_VITE_REPORT_BUNDLE: "1",
      FOXIESDECK_ANDROID_VERSION_CODE: String(releaseVersion.versionCode),
      FOXIESDECK_VITE_BUILD_ID: `android-vite-${releaseVersion.versionCode}`,
      FOXIESDECK_ANDROID_QA_ISOLATED: "0",
    };
    console.log(`Building production Vite assets for ${packageName} (${releaseVersion.versionName}, ${releaseVersion.versionCode})...`);
    execFileSync(process.execPath, [
      path.join(ROOT, "node_modules", "vite", "bin", "vite.js"),
      "build",
      "--config",
      "vite.poc.config.ts",
    ], { cwd: ROOT, env: viteEnvironment, stdio: "inherit" });

    if (await buildHasQaMock(viteOutput)) {
      throw new Error("Production Vite assets contain an isolated QA network mock or synthetic endpoint.");
    }

    const packagedViteDirectory = path.join(tempProject, "app", "src", "main", "assets", "foxiesdeck-vite");
    await fs.mkdir(path.dirname(packagedViteDirectory), { recursive: true });
    await fs.cp(viteOutput, packagedViteDirectory, { recursive: true });

    const gradleCache = path.join(ROOT, ".gradle-migration-cache");
    await fs.mkdir(gradleCache, { recursive: true });
    const buildEnvironment = {
      ...process.env,
      TEMP: tempRoot,
      TMP: tempRoot,
      TMPDIR: tempRoot,
      TWA_PROJECT_DIR: tempProject,
      TWA_KEYSTORE_PASSWORD_FILE: passwordFile,
      TWA_SKIP_WEB_BUILD: "1",
      FOXIESDECK_ANDROID_VERSION_CODE: String(releaseVersion.versionCode),
      FOXIESDECK_ANDROID_VERSION_NAME: releaseVersion.versionName,
      FOXIESDECK_ANDROID_PACKAGE_NAME: packageName,
      FOXIESDECK_ANDROID_START_URL: `https://${sourceManifest.host}/_vite-poc/`,
      FOXIESDECK_VITE_POC_MODE: "1",
      FOXIESDECK_ANDROID_QA_ISOLATED: "0",
      FOXIESDECK_ANDROID_NATIVE_ANALYTICS_ENABLED: "1",
      FOXIESDECK_BUILD_ID: `android-vite-${releaseVersion.versionCode}`,
      META_ANDROID_ENV_FILE: path.join(sourceRepo, ".env.local"),
      GRADLE_USER_HOME: path.resolve(process.env.GRADLE_USER_HOME ?? gradleCache),
    };
    console.log("Building and verifying the signed production App Bundle using the canonical Android key...");
    execFileSync(process.execPath, [path.join(ROOT, "scripts", "build-twa.mjs")], {
      cwd: ROOT,
      env: buildEnvironment,
      stdio: "inherit",
    });

    const signedAab = path.join(tempProject, "app-release-bundle.aab");
    const signedApk = path.join(tempProject, "app-release-signed.apk");
    if (!(await isFileAvailable(signedAab))) throw new Error("The Android release builder did not produce its signed AAB.");
    if (!(await isFileAvailable(signedApk))) throw new Error("The Android release builder did not produce its media-complete standalone APK.");
    for (const [label, artifact] of [["APK", signedApk], ["AAB", signedAab]]) {
      const entries = execFileSync("jar", ["tf", artifact], { encoding: "utf8" }).split(/\r?\n/u);
      const offlinePackageAudit = auditViteOfflinePackage(entries);
      if (offlinePackageAudit.forbiddenLegacyUiAssets.length > 0) {
        throw new Error(
          `The Vite ${label} contains legacy offline UI assets: ${offlinePackageAudit.forbiddenLegacyUiAssets.join(", ")}`,
        );
      }
      if (!offlinePackageAudit.hasCardDesignStylesheet) {
        throw new Error(`The Vite ${label} omitted the shared card-design stylesheet.`);
      }
      if (label === "APK") {
        const mediaIndex = JSON.parse(await fs.readFile(
          path.join(tempProject, "app", "src", "main", "assets", "ui-media-index.json"),
          "utf8",
        ));
        const mediaAudit = auditStandaloneApkMedia(mediaIndex, entries);
        if (mediaAudit.missing.length > 0 || mediaAudit.unexpected.length > 0
            || mediaAudit.actualCount !== mediaAudit.expectedCount) {
          throw new Error(
            `Standalone APK media audit failed: expected ${mediaAudit.expectedCount}, found ${mediaAudit.actualCount}; ` +
              `missing=${mediaAudit.missing.length}, unexpected=${mediaAudit.unexpected.length}`,
          );
        }
      }
    }
    await fs.mkdir(outputDirectory, { recursive: true });
    await fs.copyFile(signedAab, outputAab, fsConstants.COPYFILE_EXCL);
    await fs.copyFile(signedApk, outputApk, fsConstants.COPYFILE_EXCL);
    const [aabBytes, apkBytes] = await Promise.all([
      fs.readFile(outputAab),
      fs.readFile(outputApk),
    ]);
    console.log(JSON.stringify({
      aabPath: outputAab,
      bytes: aabBytes.byteLength,
      sha256: crypto.createHash("sha256").update(aabBytes).digest("hex"),
      apkPath: outputApk,
      apkBytes: apkBytes.byteLength,
      apkSha256: crypto.createHash("sha256").update(apkBytes).digest("hex"),
      applicationId: packageName,
      versionCode: releaseVersion.versionCode,
      versionName: releaseVersion.versionName,
      launchPath: "/_vite-poc/",
      offlineUi: "legacy offline screen, note-conversion UI, and slow-connection UI excluded; shared card CSS retained",
      signing: "canonical FoxiesDeck signing key / yeiexl (credentials not displayed)",
      qaMock: "not included; production API configuration used",
    }, null, 2));
    completed = true;
  } finally {
    if (completed) {
      await fs.rm(viteOutput, { recursive: true, force: true });
      await fs.rm(tempProjectRoot, { recursive: true, force: true, maxRetries: 8, retryDelay: 1_000 });
    } else {
      console.error(`Release build failed; isolated temporary project retained for diagnosis at ${tempProjectRoot}`);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : "Vite release AAB build failed.");
    process.exitCode = 1;
  });
}
