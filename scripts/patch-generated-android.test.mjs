import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateGoogleServicesConfig } from "./google-services-config.mjs";

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function readTextFilesRecursively(directory) {
  const contents = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      contents.push(...readTextFilesRecursively(entryPath));
      continue;
    }
    if (entry.isFile() && /\.(?:ts|tsx|java)$/u.test(entry.name)) {
      contents.push(fs.readFileSync(entryPath, "utf8"));
    }
  }
  return contents;
}

function collectFoxiesDeckEventNames(contents) {
  const names = new Set();
  for (const source of contents) {
    for (const match of source.matchAll(/["'](fd_[A-Za-z0-9_]+)["']/gu)) {
      names.add(match[1]);
    }
  }
  return names;
}

const validConfig = JSON.stringify({
  project_info: { project_id: "foxiesdeck-test" },
  client: [{
    client_info: {
      mobilesdk_app_id: "1:123456789:android:abcdef123456",
      android_client_info: { package_name: "com.example.app" },
    },
    api_key: [{ current_key: "test-key" }],
  }],
});

describe("google-services.json validation", () => {
  it("accepts config for the Android application ID", () => {
    expect(validateGoogleServicesConfig(validConfig, "com.example.app")).toEqual({
      projectId: "foxiesdeck-test",
      packageName: "com.example.app",
    });
  });

  it("rejects config for a different Android package", () => {
    expect(() => validateGoogleServicesConfig(validConfig, "com.other.app")).toThrow(
      /missing a valid Android app configuration/u,
    );
  });

  it("accepts a valid app config without optional Analytics service metadata", () => {
    expect(validateGoogleServicesConfig(validConfig, "com.example.app").packageName).toBe(
      "com.example.app",
    );
  });

  it("rejects malformed config", () => {
    expect(() => validateGoogleServicesConfig("not-json", "com.example.app")).toThrow(
      /not valid JSON/u,
    );
  });
});

describe("reproducible Android Firebase bootstrap", () => {
  it("keeps every source bridge event covered by the Meta allowlist", () => {
    const metaTemplate = fs.readFileSync(
      path.join(PROJECT_ROOT, "scripts", "android-template", "NativeMetaAnalytics.java"),
      "utf8",
    );
    const sourceEvents = collectFoxiesDeckEventNames([
      ...readTextFilesRecursively(path.join(PROJECT_ROOT, "src")),
      ...readTextFilesRecursively(path.join(PROJECT_ROOT, "scripts", "android-template")),
    ]);
    const intentionallyHandledOutsideTheAllowlist = new Set([
      "fd_app_open",
      "fd_engagement_pulse",
      "fd_unknown_event",
    ]);

    for (const eventName of sourceEvents) {
      if (intentionallyHandledOutsideTheAllowlist.has(eventName)) continue;
      expect(metaTemplate, `${eventName} is missing from NativeMetaAnalytics`).toContain(
        `"${eventName}"`,
      );
    }
  });

  it("includes the Firebase-enabled Application in generated Android sources", () => {
    const patcherSource = fs.readFileSync(
      path.join(PROJECT_ROOT, "scripts", "patch-generated-android.mjs"),
      "utf8",
    );
    expect(patcherSource).toMatch(/ANDROID_JAVA_TEMPLATE_FILES\s*=\s*\[[\s\S]*?"Application\.java"/u);
    expect(patcherSource).toContain('"NativeMetaAnalytics.java"');
    expect(patcherSource).toContain('"NativeWebViewStartup.java"');
    expect(patcherSource).toContain('"NativeBillingAsyncBridge.java"');
    expect(patcherSource).toContain('"NativeCapabilitiesAsyncBridge.java"');

    const applicationTemplate = fs.readFileSync(
      path.join(PROJECT_ROOT, "scripts", "android-template", "Application.java"),
      "utf8",
    );

    expect(applicationTemplate).toContain("package __PACKAGE__;");
    expect(applicationTemplate).toContain("FirebaseApp.initializeApp(this);");
    expect(applicationTemplate).toContain("FirebaseAnalytics.getInstance(this)");
    expect(applicationTemplate).toContain("FirebaseAnalytics.Event.APP_OPEN");
    expect(applicationTemplate).toContain("ProcessLifecycleOwner.get().getLifecycle().addObserver");
    expect(applicationTemplate).toContain("NativeWebViewStartup.initializeAtProcessStart(this, shouldPreloadWebViewProvider());");
    expect(applicationTemplate).not.toContain("NativeMetaAnalytics.initialize(this);");

    const metaTemplate = fs.readFileSync(
      path.join(PROJECT_ROOT, "scripts", "android-template", "NativeMetaAnalytics.java"),
      "utf8",
    );
    expect(metaTemplate).toContain("fb_mobile_purchase");
    expect(metaTemplate).toContain('case "fd_login":');
    expect(metaTemplate).toMatch(/case "fd_login":\s+return sourceEvent;/u);
    expect(metaTemplate).toContain('case "fd_card_added":');
    expect(metaTemplate).toContain('return sourceEvent;');
    expect(metaTemplate).toContain('"fd_play_review_requested"');
    expect(metaTemplate).toContain('"fd_play_review_unavailable"');
    expect(metaTemplate).toContain('"fd_play_review_flow_completed"');
    expect(metaTemplate).toContain('"fd_ai_practice_message"');
    expect(metaTemplate).toContain('"fd_ask_completed"');
    expect(metaTemplate).toContain("MAX_PARAMETER_COUNT = 24");
    expect(metaTemplate).toContain("logger.flush()");
    expect(metaTemplate).toContain('logger.logEvent("fb_mobile_activate_app")');
    expect(metaTemplate).toContain("LoggingBehavior.APP_EVENTS");
    expect(fs.readFileSync(
      path.join(PROJECT_ROOT, "scripts", "android-template", "NativeWebViewStartup.java"),
      "utf8",
    )).toContain("WebViewCompat.startUpWebView");
    expect(fs.readFileSync(
      path.join(PROJECT_ROOT, "scripts", "android-template", "NativeWebViewStartup.java"),
      "utf8",
    )).toContain("setShouldRunUiThreadStartUpTasks(true)");
    expect(fs.readFileSync(
      path.join(PROJECT_ROOT, "scripts", "android-template", "NativeWebViewStartup.java"),
      "utf8",
    )).toContain("public static void cancel(Context context)");
    expect(fs.readFileSync(
      path.join(PROJECT_ROOT, "scripts", "android-template", "NativeWebViewStartup.java"),
      "utf8",
    )).toContain("enqueuePreconnect");
    expect(fs.readFileSync(
      path.join(PROJECT_ROOT, "scripts", "android-template", "Application.java"),
      "utf8",
    )).not.toContain("NativeMetaAnalytics.initialize(this);");
    expect(metaTemplate).toContain('"user_id".equals(normalizedKey)');
    expect(metaTemplate).toContain('"email".equals(normalizedKey)');
    expect(patcherSource).toContain("com.facebook.internal.FacebookInitProvider");
    expect(patcherSource).toContain("ACCESS_ADSERVICES_CUSTOM_AUDIENCE");

    const webViewClientSource = fs.readFileSync(
      path.join(PROJECT_ROOT, "scripts", "android-template", "LocalMediaWebViewClient.java"),
      "utf8",
    );
    expect(webViewClientSource).toContain("NativeAnalyticsReceiver.class");
    expect(webViewClientSource).toContain("activity.sendBroadcast(analyticsIntent)");
    expect(webViewClientSource).toContain("EventReceiverActivity.class");
    expect(webViewClientSource).toContain("LOCAL_MEDIA_FALLBACK_DEBUG_MODE_ENABLED = true");
    expect(webViewClientSource).toContain("foxiesdeck:native-media-local-hit");
    expect(webViewClientSource).toContain("foxiesdeck:native-media-local-miss");
    expect(webViewClientSource).toContain("notifyLocalMediaHit(view, localPath)");
    expect(webViewClientSource).toContain("notifyLocalMediaMiss(view, localPath)");
    expect(webViewClientSource).toContain("loggedFirstChestFrameHit");
    expect(webViewClientSource).toContain("loggedFirstChestFrameMiss");
    expect(webViewClientSource).toContain("window.__foxiesDeckNativeMediaDiagnostics");
    expect(webViewClientSource).toContain("createServiceWorkerClient()");
    expect(webViewClientSource).toContain("return intercept(");
    expect(webViewClientSource).toContain("isViteServerAuthCallback(uri)");
    expect(webViewClientSource).toContain("OAuth/email verification must execute the existing server-side");
    expect(webViewClientSource).toContain("if (isViteServerAuthCallback(uri)) return false;");

    const mediaStoreSource = fs.readFileSync(
      path.join(PROJECT_ROOT, "scripts", "android-template", "NativeMediaStore.java"),
      "utf8",
    );
    expect(mediaStoreSource).toContain("Install-time packs can finish mounting");
    expect(mediaStoreSource).toContain("String refreshedPackPath = packAssetsPath;");
    expect(mediaStoreSource).toContain("new File(refreshedPackPath, relativePath)");

    const launcherActivitySource = fs.readFileSync(
      path.join(PROJECT_ROOT, "scripts", "android-template", "LauncherActivity.java"),
      "utf8",
    );
    const serviceWorkerSetupIndex = launcherActivitySource.indexOf(
      "ServiceWorkerController.getInstance().setServiceWorkerClient(",
    );
    const webViewConstructionIndex = launcherActivitySource.indexOf("webView = new WebView(this)");
    expect(serviceWorkerSetupIndex).toBeGreaterThanOrEqual(0);
    expect(serviceWorkerSetupIndex).toBeLessThan(webViewConstructionIndex);
    expect(launcherActivitySource).toContain("mediaWebViewClient.attachWebView(webView)");
    const cookieFlushPauseStart = launcherActivitySource.indexOf("protected void onPause()");
    const cookieFlushPauseEnd = launcherActivitySource.indexOf("private boolean isOfflineScreenVisible()", cookieFlushPauseStart);
    const cookieFlushPauseSource = launcherActivitySource.slice(cookieFlushPauseStart, cookieFlushPauseEnd);
    expect(cookieFlushPauseStart).toBeGreaterThanOrEqual(0);
    expect(cookieFlushPauseEnd).toBeGreaterThan(cookieFlushPauseStart);
    expect(cookieFlushPauseSource).toContain("super.onPause();");
    expect(cookieFlushPauseSource).toContain("CookieManager.getInstance().flush();");
    const bridgeSetupStart = launcherActivitySource.indexOf('Trace.beginSection("FD:WebView.javascriptBridges")');
    const bridgeSetupEnd = launcherActivitySource.indexOf("Trace.endSection();", bridgeSetupStart);
    const bridgeSetupSource = launcherActivitySource.slice(bridgeSetupStart, bridgeSetupEnd);
    const legacyBridgeBranch = bridgeSetupSource.indexOf("Existing installed Next.js shells retain");
    expect(bridgeSetupSource).toContain("WebViewCompat.addWebMessageListener(");
    expect(bridgeSetupSource.slice(0, legacyBridgeBranch)).not.toContain("addJavascriptInterface(");
    expect(bridgeSetupSource.slice(legacyBridgeBranch)).toContain("addJavascriptInterface(");
    const nativeEntrySurfaceMatch = launcherActivitySource.match(
      /private void showNativeEntrySurface\(WebView sharedWebView\)\s*\{([\s\S]*?)\n    \}/u,
    );
    expect(nativeEntrySurfaceMatch?.[1]).toBeDefined();
    expect(nativeEntrySurfaceMatch?.[1]).not.toMatch(/new\s+NativeEntryView\s*\(/u);
    expect(nativeEntrySurfaceMatch?.[1]).not.toMatch(/\.addView\s*\(/u);
    const androidTemplateSources = readTextFilesRecursively(
      path.join(PROJECT_ROOT, "scripts", "android-template"),
    );
    expect(androidTemplateSources.some((source) => /\bnew\s+NativeEntryView\s*\(/u.test(source))).toBe(false);
    const nativeEntryAssignments = Array.from(
      launcherActivitySource.matchAll(/\bnativeEntryView\s*=(?!=)\s*([^;]+);/gu),
      (match) => match[1].trim(),
    );
    expect(nativeEntryAssignments.every((value) => value === "null")).toBe(true);
    expect(launcherActivitySource).toMatch(/private boolean isNativeEntryEnabled\(\)\s*\{\s*\/\/[\s\S]*?\breturn false;\s*\}/u);
    expect(launcherActivitySource).not.toContain("native_entry_enabled");
    expect(launcherActivitySource).not.toContain("FOXIESDECK_NATIVE_ENTRY_ENABLED");
    expect(launcherActivitySource).toContain("dispatchViteNativeCapability");
    expect(launcherActivitySource).toContain("FoxiesDeckNativeApp");
    expect(launcherActivitySource).toContain("showViteBridgeCompatibilityError");

    const capabilitiesBridgeSource = fs.readFileSync(
      path.join(PROJECT_ROOT, "scripts", "android-template", "NativeCapabilitiesAsyncBridge.java"),
      "utf8",
    );
    expect(capabilitiesBridgeSource).toContain("isMainFrame");
    expect(capabilitiesBridgeSource).toContain('"www.foxiesdeck.com"');
    expect(capabilitiesBridgeSource).toContain('"foxiesdeck.com"');
    expect(capabilitiesBridgeSource).toContain('"https".equalsIgnoreCase(scheme)');
    expect(capabilitiesBridgeSource).toContain("!isMainFrame");
    expect(capabilitiesBridgeSource).toContain("isVerifiedPackagedViteDocument");
    expect(capabilitiesBridgeSource).toContain("MAX_MESSAGE_CHARS = 128_000");
    expect(capabilitiesBridgeSource).toContain("args.length() > 8");
    expect(capabilitiesBridgeSource).toContain("new ArrayBlockingQueue<>(32)");
    expect(capabilitiesBridgeSource).toContain("new ThreadPoolExecutor.AbortPolicy()");
    expect(capabilitiesBridgeSource).toContain("replyProxy.postMessage(response.toString())");
    const dispatchStart = launcherActivitySource.indexOf("private Object dispatchViteNativeCapability(");
    const dispatchEnd = launcherActivitySource.indexOf("private static void requireArgCount(", dispatchStart);
    const dispatcherSource = launcherActivitySource.slice(dispatchStart, dispatchEnd);
    expect(dispatchStart).toBeGreaterThanOrEqual(0);
    expect(dispatchEnd).toBeGreaterThan(dispatchStart);
    expect(dispatcherSource).toContain('startupPreflight && (!"loading".equals(capability)');
    expect(dispatcherSource).toContain('case "loading":');
    expect(dispatcherSource).toContain('case "entry":');
    expect(dispatcherSource).toContain('case "speech":');
    expect(dispatcherSource).toContain('case "vibration":');
    expect(dispatcherSource).toMatch(/default:\s*throw new IllegalArgumentException\("Unsupported native capability\."\)/u);

    const ttsBridgeSource = fs.readFileSync(
      path.join(PROJECT_ROOT, "scripts", "android-template", "NativeTextToSpeechBridge.java"),
      "utf8",
    );
    expect(ttsBridgeSource).toContain("requireVerifiedLocalPage");
    expect(ttsBridgeSource).toContain("isVerifiedPackagedVitePage(webView.getUrl())");

    const reviewActivitySource = fs.readFileSync(
      path.join(PROJECT_ROOT, "scripts", "android-template", "EventReceiverActivity.java"),
      "utf8",
    );
    expect(reviewActivitySource).toContain(
      'NativeMetaAnalytics.logEvent(this, "fd_play_review_requested", null);',
    );
    expect(reviewActivitySource).toContain(
      'NativeMetaAnalytics.logEvent(this, "fd_play_review_unavailable", null);',
    );
    expect(reviewActivitySource).toContain(
      'NativeMetaAnalytics.logEvent(this, "fd_play_review_flow_completed", null);',
    );
  });

  it("copies Firebase initialization into a clean generated Android project", () => {
    const tempRoot = path.resolve(os.tmpdir());
    const projectDir = fs.mkdtempSync(path.join(tempRoot, "foxiesdeck-firebase-patcher-"));

    try {
      fs.mkdirSync(path.join(projectDir, "app"), { recursive: true });
      fs.writeFileSync(
        path.join(projectDir, "app", "build.gradle"),
        `android {\n    namespace "com.example.app"\n    defaultConfig {\n        applicationId "com.example.app"\n        minSdkVersion 24\n        versionCode 7\n        versionName "1.2.3"\n    }\n}\n`,
      );
      fs.writeFileSync(
        path.join(projectDir, "build.gradle"),
        "buildscript { dependencies { classpath 'com.android.tools.build:gradle:8.9.1' } }\n",
      );
      fs.writeFileSync(path.join(projectDir, "app", "google-services.json"), validConfig);

      execFileSync(
        process.execPath,
        [path.join(PROJECT_ROOT, "scripts", "patch-generated-android.mjs")],
        {
          // Keep the fixture isolated from the developer's .env.local. The
          // patcher intentionally reads that file when the process environment
          // does not provide Meta credentials.
          cwd: projectDir,
          env: {
            ...process.env,
            TWA_PROJECT_DIR: projectDir,
            META_ANDROID_ENV_FILE: path.join(projectDir, ".env.local"),
            META_APP_ID: "",
            META_CLIENT_TOKEN: "",
          },
          stdio: "pipe",
        },
      );

      const packageJavaDir = path.join(
        projectDir,
        "app",
        "src",
        "main",
        "java",
        "com",
        "example",
        "app",
      );
      const applicationSource = fs.readFileSync(path.join(packageJavaDir, "Application.java"), "utf8");
      const nativeLoadingCatalogSource = fs.readFileSync(
        path.join(packageJavaDir, "NativeLoadingCatalog.java"),
        "utf8",
      );
      const capabilitiesBridgeSource = fs.readFileSync(
        path.join(packageJavaDir, "NativeCapabilitiesAsyncBridge.java"),
        "utf8",
      );
      const patchedGradle = fs.readFileSync(path.join(projectDir, "app", "build.gradle"), "utf8");
      const patchedManifest = fs.readFileSync(
        path.join(projectDir, "app", "src", "main", "AndroidManifest.xml"),
        "utf8",
      );
      const fileProviderPaths = fs.readFileSync(
        path.join(projectDir, "app", "src", "main", "res", "xml", "file_paths.xml"),
        "utf8",
      );
      const notificationIcon = fs.readFileSync(
        path.join(projectDir, "app", "src", "main", "res", "drawable", "ic_notification.xml"),
        "utf8",
      );
      const proguardRules = fs.readFileSync(path.join(projectDir, "app", "proguard-rules.pro"), "utf8");
      const pushMessagingService = fs.readFileSync(
        path.join(packageJavaDir, "NativePushMessagingService.java"),
        "utf8",
      );

      expect(applicationSource).toContain("package com.example.app;");
      expect(applicationSource).toContain("FirebaseApp.initializeApp(this);");
      expect(applicationSource).toContain("FirebaseAnalytics.Event.APP_OPEN");
      expect(nativeLoadingCatalogSource).toContain("random.nextInt(index + 1)");
      expect(nativeLoadingCatalogSource).toContain("Foxy is getting ready to open");
      expect(nativeLoadingCatalogSource).toContain("new String[Math.min(8, candidates.length)]");
      expect(capabilitiesBridgeSource).toContain("package com.example.app;");
      expect(patchedGradle).toContain("id 'com.google.gms.google-services'");
      expect(patchedGradle).toContain("implementation 'com.google.firebase:firebase-analytics'");
      expect(patchedGradle).toContain("implementation 'com.google.firebase:firebase-messaging'");
      expect(patchedGradle).toContain("implementation platform('com.google.firebase:firebase-bom:35.2.0')");
      expect(patchedGradle).toContain("implementation 'com.facebook.android:facebook-core:19.0.1'");
      expect(patchedGradle).toContain("implementation 'androidx.webkit:webkit:1.17.1'");
      expect(patchedGradle).toContain('resValue "string", "meta_analytics_enabled", "false"');
      expect(patchedGradle).toContain('resValue "string", "launchUrl", "https://www.foxiesdeck.com/native-launch"');
      expect(fs.readFileSync(path.join(projectDir, "build.gradle"), "utf8")).toContain("mavenCentral()");
      expect(patchedManifest).toContain('android:name="com.example.app.Application"');
      expect(patchedManifest).toContain('android:name="com.example.app.NativeAnalyticsReceiver"');
      expect(patchedManifest).toContain('android:name="com.example.app.NativePushMessagingService"');
      expect(patchedManifest).toContain('android:name="com.google.firebase.MESSAGING_EVENT"');
      expect(patchedManifest).toContain('android:name="firebase_messaging_auto_init_enabled"');
      expect(patchedManifest).toContain('android:value="false"');
      expect(pushMessagingService).toContain("R.drawable.ic_notification");
      expect(notificationIcon).toContain('<vector xmlns:android=');
      expect(proguardRules).toContain("-keep class com.example.app.NativePushMessagingService { *; }");
      expect(patchedManifest).toContain('android:exported="false"');
      expect(patchedManifest).not.toContain('android:host="event"');
      expect(patchedManifest).not.toContain('android:name="com.facebook.sdk.ApplicationId"');
      expect(patchedManifest).toContain('android:name="com.facebook.internal.FacebookInitProvider"');
      expect(patchedManifest).toContain('tools:node="remove"');
      expect(patchedManifest).toContain('android:name="android.hardware.screen.portrait"');
      expect(patchedManifest).toContain('android:required="false"');
      expect(patchedManifest).toContain('android:name="androidx.core.content.FileProvider"');
      expect(patchedManifest).toContain('android:name="android.intent.action.TTS_SERVICE"');
      expect(fileProviderPaths).toContain('path="camera/"');

      const offlineShellSource = path.join(PROJECT_ROOT, "public", "offline-shell");
      const packagedOfflineShell = path.join(projectDir, "app", "src", "main", "assets", "foxiesdeck-offline");
      for (const requiredFile of ["index.html", "offline-shell.js", "card-renderer.js", "card-design.css", "super-water.ttf"]) {
        expect(fs.readFileSync(path.join(packagedOfflineShell, requiredFile)))
          .toEqual(fs.readFileSync(path.join(offlineShellSource, requiredFile)));
      }
    } finally {
      const resolvedProjectDir = path.resolve(projectDir);
      if (!resolvedProjectDir.startsWith(`${tempRoot}${path.sep}`)) {
        throw new Error("Refusing to remove Android test fixture outside the temporary directory.");
      }
      fs.rmSync(resolvedProjectDir, { recursive: true, force: true });
    }
  }, 60_000);

  it("materializes Meta metadata only when both build credentials are configured", () => {
    const tempRoot = path.resolve(os.tmpdir());
    const projectDir = fs.mkdtempSync(path.join(tempRoot, "foxiesdeck-meta-patcher-"));
    const appId = "123456789";
    const clientToken = "test-client-token";

    try {
      fs.mkdirSync(path.join(projectDir, "app"), { recursive: true });
      fs.writeFileSync(
        path.join(projectDir, "app", "build.gradle"),
        `android {\n    namespace "com.example.meta"\n    defaultConfig {\n        applicationId "com.example.meta"\n        minSdkVersion 24\n        versionCode 7\n        versionName "1.2.3"\n    }\n}\n`,
      );
      fs.writeFileSync(
        path.join(projectDir, "build.gradle"),
        "buildscript { dependencies { classpath 'com.android.tools.build:gradle:8.9.1' } }\n",
      );
      fs.writeFileSync(
        path.join(projectDir, "app", "google-services.json"),
        validConfig.replace("com.example.app", "com.example.meta"),
      );

      const patcherOutput = execFileSync(
        process.execPath,
        [path.join(PROJECT_ROOT, "scripts", "patch-generated-android.mjs")],
        {
          // Keep the fixture isolated from the developer's .env.local while
          // still exercising explicit process-environment credentials.
          cwd: projectDir,
          env: {
            ...process.env,
            TWA_PROJECT_DIR: projectDir,
            META_ANDROID_ENV_FILE: path.join(projectDir, ".env.local"),
            META_APP_ID: appId,
            META_CLIENT_TOKEN: clientToken,
          },
          encoding: "utf8",
          stdio: ["ignore", "pipe", "pipe"],
        },
      );

      const patchedGradle = fs.readFileSync(path.join(projectDir, "app", "build.gradle"), "utf8");
      const patchedManifest = fs.readFileSync(
        path.join(projectDir, "app", "src", "main", "AndroidManifest.xml"),
        "utf8",
      );

      expect(patchedGradle).toContain(`facebook_app_id", "${appId}"`);
      expect(patchedGradle).toContain(`facebook_client_token", "${clientToken}"`);
      expect(patchedManifest).toContain('android:name="com.facebook.sdk.ApplicationId"');
      expect(patchedManifest).toContain('android:name="com.facebook.sdk.ClientToken"');
      expect(patchedManifest).toContain('android:name="com.facebook.sdk.AutoInitEnabled"');
      expect(patchedManifest).toContain('android:value="false"');
      expect(patchedManifest).toContain('android:name="com.google.android.gms.permission.AD_ID" />');
      expect(patchedManifest).toContain('android:name="com.facebook.internal.FacebookInitProvider"');
      expect(patchedManifest).toContain('tools:node="remove"');
      expect(patcherOutput).toContain('"metaAnalyticsConfigured": true');
      expect(patcherOutput).not.toContain(appId);
      expect(patcherOutput).not.toContain(clientToken);
    } finally {
      const resolvedProjectDir = path.resolve(projectDir);
      if (!resolvedProjectDir.startsWith(`${tempRoot}${path.sep}`)) {
        throw new Error("Refusing to remove Android test fixture outside the temporary directory.");
      }
      fs.rmSync(resolvedProjectDir, { recursive: true, force: true });
    }
  }, 60_000);
});

describe("packaged Vite startup failure handling", () => {
  it("shows a retryable local error for failed critical bundle loads without remote UI fallback", () => {
    const webViewClient = fs.readFileSync(
      path.join(PROJECT_ROOT, "scripts", "android-template", "LocalMediaWebViewClient.java"),
      "utf8",
    );
    const launcherActivity = fs.readFileSync(
      path.join(PROJECT_ROOT, "scripts", "android-template", "LauncherActivity.java"),
      "utf8",
    );

    expect(webViewClient).toContain("onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse errorResponse)");
    expect(webViewClient).toContain('path.startsWith("/_vite-poc/assets/")');
    expect(webViewClient).toContain("isVitePocUiDocumentUrl(uri.toString())");
    expect(webViewClient).toContain("showVitePocStartupFailure(failedPath, statusOrErrorCode)");
    expect(launcherActivity).toContain("no remote UI fallback will be attempted.");
    expect(launcherActivity).toContain('.setPositiveButton("Retry"');
    expect(launcherActivity).toContain("webView.reload();");
    expect(launcherActivity).toContain('.setNegativeButton("Close"');
    expect(launcherActivity).toContain("vitePocHandoffCompleted || vitePocStartupFailureDialogVisible");
  });
});

describe("legacy service worker upgrade safety", () => {
  it("retires stale workers in the APK-served preflight before opening the packaged Vite UI", () => {
    const launcher = fs.readFileSync(
      path.join(PROJECT_ROOT, "scripts", "android-template", "LauncherActivity.java"),
      "utf8",
    );
    const webViewClient = fs.readFileSync(
      path.join(PROJECT_ROOT, "scripts", "android-template", "LocalMediaWebViewClient.java"),
      "utf8",
    );
    const loadStartUrl = launcher.match(/private void loadStartUrl\(Intent intent\)\s*\{([\s\S]*?)\n    \}/u)?.[1] ?? "";
    const preflight = launcher.match(/private void loadViteBundleAfterServiceWorkerPreflight\(Uri launch\)\s*\{([\s\S]*?)\n    \}/u)?.[1] ?? "";
    const preflightScript = preflight.match(/String script = ([\s\S]*?);\s*String html =/u)?.[1] ?? "";
    const completion = launcher.match(/completeVitePocServiceWorkerPreflight\(\)\s*\{([\s\S]*?)\n        \}/u)?.[1] ?? "";

    expect(loadStartUrl).toContain("loadViteBundleAfterServiceWorkerPreflight(launch);");
    expect(preflight).toContain('appOrigin + "/_vite-poc/"');
    expect(preflightScript).toContain("registration.scope!==localScope");
    expect(preflightScript).toContain("registration.unregister()");
    expect(preflightScript).toContain("workers.getRegistrations()");
    expect(preflightScript).toContain("legacy_worker_remains");
    expect(preflightScript).toContain("legacy_sw_preflight_failed");
    expect(preflightScript).not.toMatch(/localStorage\.clear|caches\.delete|indexedDB\.deleteDatabase/u);
    expect(preflight).toContain('webView.loadUrl(appOrigin + "/_vite-poc/__native_preflight__.html");');
    expect(webViewClient).toContain('if ("/_vite-poc/__native_preflight__.html".equals(path))');
    expect(webViewClient).toContain('String assetPath = "foxiesdeck-vite/" + relativePath;');
    expect(completion).toContain(".putInt(VITE_LEGACY_SW_PREFLIGHT_VERSION_KEY, VITE_LEGACY_SW_PREFLIGHT_VERSION)");
    expect(completion).toContain(".commit();");
    expect(completion).toContain("restartWebViewAfterViteServiceWorkerCleanup");
  });
});

describe("Android WebView file input support", () => {
  it("forwards web file inputs to the native picker and returns the selected URIs", () => {
    const launcherSource = fs.readFileSync(
      path.join(PROJECT_ROOT, "scripts", "android-template", "LauncherActivity.java"),
      "utf8",
    );

    expect(launcherSource).toContain("onShowFileChooser");
    expect(launcherSource).toContain("fileChooserParams.createIntent()");
    expect(launcherSource).toContain("createCameraCaptureIntent()");
    expect(launcherSource).toContain("FileProvider.getUriForFile");
    expect(launcherSource).toContain("FileChooserParams.parseResult(resultCode, data)");
    expect(launcherSource).toContain("pendingFileChooserCallback.onReceiveValue(null)");

    const patcherSource = fs.readFileSync(
      path.join(PROJECT_ROOT, "scripts", "patch-generated-android.mjs"),
      "utf8",
    );
    expect(patcherSource).toContain('android:name="androidx.core.content.FileProvider"');
    expect(patcherSource).toContain('path="camera/"');
  });
});

describe("Native loading visual test mode", () => {
  it("keeps the loading screen visible and advances its cartoon progress states", () => {
    const launcherSource = fs.readFileSync(
      path.join(PROJECT_ROOT, "scripts", "android-template", "LauncherActivity.java"),
      "utf8",
    );

    expect(launcherSource).toContain('NATIVE_LOADING_TEST_PARAMETER = "native-loading-test"');
    expect(launcherSource).toContain("beginNativeLoadingVisualTest");
    expect(launcherSource).toContain("NATIVE_LOADING_TEST_STEP_DELAY_MS = 1200L");
    expect(launcherSource).toContain("Foxies are stretching their tails...");
    expect(launcherSource).toContain("Cards are ready to play!");
    expect(launcherSource).toContain("int[] progress = {8, 24, 48, 60, 68, 76, 88, 100}");
  });

  it("passes eight cards into the native renderer and staggers their two groups", () => {
    const launcherSource = fs.readFileSync(
      path.join(PROJECT_ROOT, "scripts", "android-template", "LauncherActivity.java"),
      "utf8",
    );
    const indicatorSource = fs.readFileSync(
      path.join(PROJECT_ROOT, "scripts", "android-template", "NativeLoadingIndicatorView.java"),
      "utf8",
    );
    const patcherSource = fs.readFileSync(
      path.join(PROJECT_ROOT, "scripts", "patch-generated-android.mjs"),
      "utf8",
    );

    expect(launcherSource).toContain('new String[]{"bacteria", "card", "efficiency", "courtesy", "abandon", "ability", "able", "about"}');
    expect(launcherSource).toContain("int count = Math.min(8, cards.length());");
    expect(indicatorSource).toContain("new PathInterpolator(0.68f, 0f, 0.32f, 1f)");
    expect(indicatorSource).toContain("CARD_HOLD_DURATION_MS = 420L");
    expect(indicatorSource).toContain("CARD_MOTION_DURATION_MS = 400L");
    expect(indicatorSource).toContain("CARD_STAGGER_DURATION_MS = 130L");
    expect(indicatorSource).toContain("float enterElapsedMs = elapsedMs");
    expect(indicatorSource).not.toContain(
      "drawLoadingCardAt(canvas, cardBounds, sourceIndex, -travelDistance * easedProgress);\n                drawLoadingCardAt",
    );
    expect(patcherSource).toContain(".slice(0, 8)");
    expect(patcherSource).toContain("String[] translations = new String[8];");
  });
});

describe("Native WebView bootstrap suppression", () => {
  it("only hides the explicit web bootstrap overlay, not fixed app screens using the splash logo", () => {
    const launcherSource = fs.readFileSync(
      path.join(PROJECT_ROOT, "scripts", "android-template", "LauncherActivity.java"),
      "utf8",
    );

    expect(launcherSource).toContain("document.querySelectorAll('[data-mobile-gateway-bootstrap]')");
    expect(launcherSource).toContain("node.style.setProperty('display','none','important')");
    expect(launcherSource).not.toContain("document.querySelectorAll('img')");
    expect(launcherSource).not.toContain("source.indexOf('splash.png')");
    expect(launcherSource).not.toContain("getComputedStyle(node).position==='fixed'");
  });
});
