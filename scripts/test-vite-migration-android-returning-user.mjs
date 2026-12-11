#!/usr/bin/env node
import crypto from "node:crypto";
import { execFileSync as execFileSyncRaw } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { loadEnv } from "vite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cdpUrl = process.env.FOXIESDECK_ANDROID_CDP_URL ?? "http://127.0.0.1:9223";
const launchIsolatedBrowser = process.env.FOXIESDECK_TEST_BROWSER === "launch";
const requestedSurfaceTest = process.env.FOXIESDECK_ANDROID_TEST_SURFACE ?? null;
const configuredLandingReadyTimeoutMs = Number.parseInt(process.env.FOXIESDECK_ANDROID_LANDING_READY_TIMEOUT_MS ?? "", 10);
const landingReadyTimeoutMs = Number.isFinite(configuredLandingReadyTimeoutMs)
  ? Math.max(1_000, Math.min(configuredLandingReadyTimeoutMs, 90_000))
  : 90_000;
const androidTouchOffsetsByTarget = new Map();
const androidDisplaySizesBySerial = new Map();
const expectedAndroidQaPackage = process.env.FOXIESDECK_ANDROID_EXPECTED_PACKAGE ?? "com.LigidTools.Glidecore.qa3";
function assertAndroidQaForeground(serial) {
  const windowDump = execFileSyncRaw("adb", ["-s", serial, "shell", "dumpsys", "window"], {
    encoding: "utf8",
    windowsHide: true,
    stdio: ["ignore", "pipe", "ignore"],
  });
  const focusedWindow = windowDump.split(/\r?\n/u).find((line) => line.includes("mCurrentFocus="));
  if (!focusedWindow?.includes(`${expectedAndroidQaPackage}/`)) {
    throw new Error(`Refusing Android input because isolated QA package lost foreground: ${focusedWindow?.trim() ?? "focus unavailable"}`);
  }
}
function execFileSync(file, args, options) {
  if (file === "adb" && Array.isArray(args) && args.includes("input")) {
    const serialIndex = args.indexOf("-s");
    const serial = serialIndex >= 0 ? args[serialIndex + 1] : null;
    if (!serial) throw new Error("Refusing Android input without an explicit ADB serial.");
    assertAndroidQaForeground(serial);
  }
  return execFileSyncRaw(file, args, options);
}
const supportedFocusedSurfaceTests = new Set([
  "landing-readiness-only",
  "pricing-details-touch",
  "missions-panel-touch",
  "profile-picture-picker-touch",
  "account-settings-touch",
  "theme-picker-touch",
  "landing-language-touch",
  "landing-language-selection-touch",
  "account-menu-touch",
  "draw-overlay-touch",
  "draw-overlay-android-back",
  "quiz-worker-timing",
  "quiz-first-answer-touch",
  "card-swipe-add-touch",
  "card-group-open-diagnostic",
  "card-group-add-touch",
  "card-podium-touch",
  "custom-card-create-touch",
  "card-center-touch",
  "landing-overlays-touch",
  "mobile-main-nav-touch",
  "android-back-to-landing",
  "mission-claim-touch",
  "ask-chat-touch",
  "word-challenge-complete-level-touch",
  "memory-game-complete-level-touch",
  "word-match-incorrect-pair-touch",
  "word-match-complete-level-touch",
  "games-launch-touch",
  "word-challenge-answer-touch",
  "daily-streak-calendar-touch",
  "leaderboard-consent-touch",
  "learned-review-intro-touch",
  "ai-practice-chat-touch",
  "free-card-limit-touch",
  "landing-card-sheets-touch",
  "image-translate-touch",
  "image-translate-gallery-submit-touch",
  "offline-note-close-protection-touch",
]);
if (requestedSurfaceTest && !supportedFocusedSurfaceTests.has(requestedSurfaceTest)) {
  throw new Error(`Unknown focused Android surface test: ${requestedSurfaceTest}`);
}
if (!requestedSurfaceTest && process.env.FOXIESDECK_ANDROID_ALLOW_FULL_RETURNING_USER !== "1") {
  throw new Error(
    "Refusing to run the comprehensive returning-user scenario implicitly. Set FOXIESDECK_ANDROID_TEST_SURFACE to a supported isolated surface, or explicitly opt in with FOXIESDECK_ANDROID_ALLOW_FULL_RETURNING_USER=1.",
  );
}
const reportPath = path.resolve(process.env.FOXIESDECK_ANDROID_QUIZ_REPORT
  ?? path.join(root, ".android-migration-artifacts", "vite-android-returning-user-quiz-smoke.json"));
const screenshotPath = path.resolve(process.env.FOXIESDECK_ANDROID_QUIZ_SCREENSHOT
  ?? path.join(root, ".android-migration-artifacts", "emulator-returning-user-quiz-smoke.png"));
const quizStateScreenshotPath = path.resolve(process.env.FOXIESDECK_ANDROID_QUIZ_STATE_SCREENSHOT
  ?? path.join(root, ".android-migration-artifacts", "emulator-returning-user-quiz-state.png"));
const appOrigin = new URL(process.env.FOXIESDECK_ANDROID_TEST_ORIGIN ?? "https://www.foxiesdeck.com").origin;
const isAppApiPath = (url) => url.origin === appOrigin && /(?:^|\/)api\//u.test(url.pathname);
const appQuery = requestedSurfaceTest === "landing-readiness-only"
  ? "?__poc_profile=1"
  : requestedSurfaceTest === "offline-note-close-protection-touch"
    ? "?visualTest=offline-notes"
    : "";
const appUrl = `${appOrigin}/_vite-poc/${appQuery}`;
let imageTranslateNormalizedFixtureDataUrl = null;
const imageTranslateFixtureName = "FoxiesDeckMigrationImageFixture-20261209.jpg";
if (requestedSurfaceTest === "image-translate-gallery-submit-touch") {
  const fixturePath = process.env.FOXIESDECK_ANDROID_IMAGE_NORMALIZED_FIXTURE;
  if (!fixturePath) throw new Error("Set FOXIESDECK_ANDROID_IMAGE_NORMALIZED_FIXTURE to a synthetic JPEG fixture.");
  const fixtureBytes = await fs.readFile(path.resolve(fixturePath));
  if (fixtureBytes.length < 4 || fixtureBytes[0] !== 0xff || fixtureBytes[1] !== 0xd8) {
    throw new Error("The image-translation normalization fixture must be a JPEG.");
  }
  imageTranslateNormalizedFixtureDataUrl = `data:image/jpeg;base64,${fixtureBytes.toString("base64")}`;
}
const isViteAppUrl = (value) => {
  try {
    const url = new URL(value);
    return url.origin === appOrigin
      && (url.pathname === "/_vite-poc" || url.pathname.startsWith("/_vite-poc/"));
  } catch {
    return false;
  }
};
async function navigateToReactRouterRoute(page, routePath) {
  const normalizedPath = routePath.startsWith("/") ? routePath : `/${routePath}`;
  const destination = normalizedPath === "/"
    ? "/_vite-poc/"
    : `/_vite-poc${normalizedPath}`;
  await page.evaluate((pathname) => {
    const previousState = window.history.state && typeof window.history.state === "object"
      ? window.history.state
      : {};
    const state = {
      ...previousState,
      usr: null,
      key: `android-acceptance-${Date.now()}`,
      idx: Number.isSafeInteger(previousState.idx) ? previousState.idx + 1 : 1,
    };
    window.history.pushState(state, "", pathname);
    window.dispatchEvent(new PopStateEvent("popstate", { state }));
  }, destination);
}
async function mapAndroidTouchPoints(page, cssPoints) {
  const viewport = await page.evaluate(() => ({
    dpr: window.devicePixelRatio,
    width: window.innerWidth,
    height: window.innerHeight,
    screenWidth: window.screen.width,
    screenHeight: window.screen.height,
    visualViewport: window.visualViewport ? {
      width: window.visualViewport.width,
      height: window.visualViewport.height,
      scale: window.visualViewport.scale,
      offsetTop: window.visualViewport.offsetTop,
    } : null,
  }));
  const targets = await fetch(`${cdpUrl}/json/list`).then((response) => response.json());
  const target = targets.find((item) => item.type === "page" && item.url === page.url());
  if (!target?.description) throw new Error("Could not resolve Android WebView screen offset for ADB touch injection.");
  const screen = JSON.parse(target.description);
  if (!Number.isFinite(screen.screenX) || !Number.isFinite(screen.screenY)) {
    throw new Error("Android WebView CDP target did not provide a valid screen offset.");
  }
  const serial = process.env.FOXIESDECK_ANDROID_DEVICE_SERIAL ?? "emulator-5554";
  let displaySize = androidDisplaySizesBySerial.get(serial);
  if (!displaySize) {
    const sizeOutput = execFileSync("adb", ["-s", serial, "shell", "wm", "size"], {
      encoding: "utf8",
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const matches = [...sizeOutput.matchAll(/(?:Physical|Override) size:\s*(\d+)x(\d+)/g)];
    const effectiveSize = matches.at(-1);
    if (!effectiveSize) throw new Error(`Could not read Android display bounds from wm size: ${sizeOutput.trim()}`);
    displaySize = { width: Number(effectiveSize[1]), height: Number(effectiveSize[2]) };
    androidDisplaySizesBySerial.set(serial, displaySize);
  }
  const targetKey = `${serial}:${target.id}`;
  const cachedOffset = androidTouchOffsetsByTarget.get(targetKey);
  const currentOffset = { x: screen.screenX, y: screen.screenY };
  // CDP's WebView description can report transient, impossible screen offsets after route/sheet transitions.
  // Only seed the per-target cache from a plausible app-window origin near the display's top-left corner.
  const currentOffsetIsPlausible = currentOffset.x >= 0
    && currentOffset.x <= displaySize.width * 0.2
    && currentOffset.y >= 0
    && currentOffset.y <= displaySize.height * 0.2;
  const usedOffset = cachedOffset ?? (currentOffsetIsPlausible ? currentOffset : null);
  if (!usedOffset) {
    throw new Error(`CDP reported an implausible first WebView screen offset; refusing ADB touch. ${JSON.stringify({ targetId: target.id, currentOffset, displaySize })}`);
  }
  if (!cachedOffset) androidTouchOffsetsByTarget.set(targetKey, usedOffset);
  const points = cssPoints.map(({ x, y }) => ({
    cssX: x,
    cssY: y,
    screenX: Math.round(usedOffset.x + x * viewport.dpr),
    screenY: Math.round(usedOffset.y + y * viewport.dpr),
  }));
  const outsidePoint = points.find(({ screenX, screenY }) => screenX < 0
    || screenX >= displaySize.width
    || screenY < 0
    || screenY >= displaySize.height);
  if (outsidePoint) {
    throw new Error(`Refusing out-of-display ADB touch. ${JSON.stringify({ targetId: target.id, cssPoints, viewport, currentOffset, usedOffset, displaySize, screenPoint: outsidePoint })}`);
  }
  return {
    targetId: target.id,
    currentOffset,
    usedOffset,
    cachedOffsetUsed: Boolean(cachedOffset),
    displaySize,
    devicePixelRatio: viewport.dpr,
    points,
    serial,
  };
}
async function dispatchAndroidTouchTap(page, x, y) {
  const mapped = await mapAndroidTouchPoints(page, [{ x, y }]);
  const [point] = mapped.points;
  const { screenX, screenY } = point;
  execFileSync("adb", ["-s", mapped.serial, "shell", "input", "tap", String(screenX), String(screenY)], {
    windowsHide: true,
    stdio: "pipe",
  });
  await new Promise((resolve) => setTimeout(resolve, 150));
  return {
    screenX,
    screenY,
    cssX: point.cssX,
    cssY: point.cssY,
    serial: mapped.serial,
    devicePixelRatio: mapped.devicePixelRatio,
    targetId: mapped.targetId,
    currentOffset: mapped.currentOffset,
    usedOffset: mapped.usedOffset,
    cachedOffsetUsed: mapped.cachedOffsetUsed,
    displaySize: mapped.displaySize,
  };
}
async function armAndroidTouchProbe(page, locator, probeName) {
  return locator.evaluate((element, name) => {
    const rect = element.getBoundingClientRect();
    const x = rect.x + rect.width / 2;
    const y = rect.y + rect.height / 2;
    const summarize = (candidate) => {
      const style = getComputedStyle(candidate);
      const box = candidate.getBoundingClientRect();
      return {
        tag: candidate.tagName,
        id: candidate.id || null,
        className: typeof candidate.className === "string" ? candidate.className : null,
        role: candidate.getAttribute("role"),
        ariaLabel: candidate.getAttribute("aria-label"),
        testId: candidate.getAttribute("data-testid"),
        pointerEvents: style.pointerEvents,
        position: style.position,
        zIndex: style.zIndex,
        rect: { x: box.x, y: box.y, width: box.width, height: box.height },
        isTarget: candidate === element,
        containsTarget: candidate.contains(element),
      };
    };
    const events = [];
    const listener = (event) => {
      if (Math.abs(event.clientX - x) <= Math.max(rect.width / 2, 1)
        && Math.abs(event.clientY - y) <= Math.max(rect.height / 2, 1)) {
        events.push({
          type: event.type,
          trusted: event.isTrusted,
          clientX: event.clientX,
          clientY: event.clientY,
          target: event.target instanceof Element ? summarize(event.target) : null,
          composedPath: event.composedPath().slice(0, 6)
            .filter((entry) => entry instanceof Element)
            .map(summarize),
        });
      }
    };
    for (const type of ["pointerdown", "pointerup", "click"]) {
      document.addEventListener(type, listener, true);
    }
    const stack = document.elementsFromPoint(x, y).slice(0, 8).map(summarize);
    const probes = window.__foxiesDeckAndroidTouchProbes ??= {};
    probes[name] = events;
    return { rect: rect.toJSON(), center: { x, y }, stack };
  }, probeName);
}
async function dispatchAndroidTouchSwipe(page, startX, startY, endX, endY, durationMs = 350) {
  const mapped = await mapAndroidTouchPoints(page, [{ x: startX, y: startY }, { x: endX, y: endY }]);
  const [startPoint, endPoint] = mapped.points;
  execFileSync("adb", [
    "-s", mapped.serial,
    "shell", "input", "swipe",
    String(startPoint.screenX), String(startPoint.screenY),
    String(endPoint.screenX), String(endPoint.screenY),
    String(durationMs),
  ], { windowsHide: true, stdio: "pipe" });
  await new Promise((resolve) => setTimeout(resolve, durationMs + 150));
  return {
    startPoint,
    endPoint,
    durationMs,
    targetId: mapped.targetId,
    currentOffset: mapped.currentOffset,
    usedOffset: mapped.usedOffset,
    cachedOffsetUsed: mapped.cachedOffsetUsed,
    displaySize: mapped.displaySize,
    devicePixelRatio: mapped.devicePixelRatio,
  };
}
async function waitForStableVisibleTouchTarget(locator, timeoutMs = 5_000) {
  return locator.evaluate(async (element, timeout) => {
    const animationRoot = element.closest("[data-mobile-bottom-sheet], [data-image-text-translate-tutorial]") ?? element;
    const panel = animationRoot.querySelector("[data-mobile-bottom-sheet-panel]");
    const animatedRoot = panel ?? animationRoot;
    const deadline = performance.now() + timeout;
    let previousRect = null;
    let stableFrames = 0;
    let latestRect = null;
    while (performance.now() < deadline) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const rect = element.getBoundingClientRect();
      latestRect = rect.toJSON();
      const insideViewport = rect.width > 0
        && rect.height > 0
        && rect.left >= -1
        && rect.top >= -1
        && rect.right <= window.innerWidth + 1
        && rect.bottom <= window.innerHeight + 1;
      const animations = panel ? panel.getAnimations() : animatedRoot.getAnimations({ subtree: true });
      const targetAnimating = animations
        .some((animation) => animation.playState === "running");
      const rectStable = previousRect
        && Math.abs(previousRect.x - rect.x) < 0.5
        && Math.abs(previousRect.y - rect.y) < 0.5
        && Math.abs(previousRect.width - rect.width) < 0.5
        && Math.abs(previousRect.height - rect.height) < 0.5;
      if (insideViewport && !targetAnimating && rectStable) stableFrames += 1;
      else stableFrames = 0;
      if (stableFrames >= 3) return rect.toJSON();
      previousRect = { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    }
    throw new Error(`Android touch target did not settle visibly within ${timeout}ms: ${JSON.stringify(latestRect)}`);
  }, timeoutMs);
}
async function waitForUnobstructedAndroidTouchTarget(locator, timeoutMs = 12_000) {
  return locator.evaluate(async (element, timeout) => {
    const deadline = performance.now() + timeout;
    let stableFrames = 0;
    let latest = null;
    while (performance.now() < deadline) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const rect = element.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const hit = document.elementFromPoint(x, y);
      const targetOwnsHit = Boolean(hit && (hit === element || element.contains(hit)));
      const inViewport = rect.width > 0 && rect.height > 0
        && rect.left >= 0 && rect.top >= 0
        && rect.right <= window.innerWidth && rect.bottom <= window.innerHeight;
      const style = getComputedStyle(element);
      const ready = targetOwnsHit && inViewport && style.visibility === "visible"
        && style.display !== "none" && style.pointerEvents !== "none";
      latest = {
        ready,
        x,
        y,
        rect: rect.toJSON(),
        hit: hit ? {
          tag: hit.tagName,
          role: hit.getAttribute("role"),
          ariaLabel: hit.getAttribute("aria-label"),
          className: typeof hit.className === "string" ? hit.className.slice(0, 180) : "",
        } : null,
      };
      stableFrames = ready ? stableFrames + 1 : 0;
      if (stableFrames >= 3) return latest;
    }
    return { ...latest, ready: false, timeoutMs: timeout };
  }, timeoutMs);
}
function summarizeCpuProfile(profile) {
  const nodesById = new Map(profile.nodes.map((node) => [node.id, node]));
  const frameSamples = new Map();
  for (const [index, nodeId] of profile.samples.entries()) {
    const frame = nodesById.get(nodeId)?.callFrame;
    if (!frame) continue;
    const key = `${frame.url}:${frame.lineNumber}:${frame.columnNumber}:${frame.functionName}`;
    const current = frameSamples.get(key) ?? {
      functionName: frame.functionName || "(anonymous)",
      url: frame.url,
      lineNumber: frame.lineNumber + 1,
      columnNumber: frame.columnNumber + 1,
      sampleCount: 0,
      selfSampledMs: 0,
    };
    current.sampleCount += 1;
    current.selfSampledMs += (profile.timeDeltas?.[index] ?? 0) / 1_000;
    frameSamples.set(key, current);
  }
  return {
    sampleCount: profile.samples.length,
    sampledDurationMs: Math.round((profile.endTime - profile.startTime) / 1_000),
    topSelfSampledFrames: [...frameSamples.values()]
      .sort((left, right) => right.selfSampledMs - left.selfSampledMs)
      .slice(0, 30)
      .map((frame) => ({ ...frame, selfSampledMs: Math.round(frame.selfSampledMs * 10) / 10 })),
  };
}
const envDirectory = path.resolve(process.env.FOXIESDECK_ENV_DIR ?? path.resolve(root, "..", "kartlarladil"));
const publicEnv = loadEnv("production", envDirectory, "NEXT_PUBLIC_");
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? publicEnv.NEXT_PUBLIC_SUPABASE_URL;
if (!supabaseUrl) throw new Error("The emulator test requires the configured public Supabase URL.");
const supabaseHost = new URL(supabaseUrl).host;

const userId = crypto.randomUUID();
const email = process.env.FOXIESDECK_ANDROID_QA_EMAIL ?? "android-returning-user@example.invalid";
const nowSeconds = Math.floor(Date.now() / 1000);
const profile = {
  displayName: "Foxy Android Test",
  preferredLanguageCode: "de",
  preferredUiLocale: "en",
  preferredTier: "A1",
  onboardingCompleted: true,
  aiPracticePoints: 0,
  chestPoints: 0,
  streakPoints: 0,
  missionPoints: 0,
  quizResultPoints: 0,
  quizResultMedals: 0,
  gamePoints: 0,
  gemPoints: 0,
  // Supply synthetic-only balance so the real podium removal confirmation is
  // enabled; the corresponding mocked mutation spends the exact 40-gem cost.
  blueGems: 100,
  greenGems: 0,
  purpleGems: 0,
  pushMarketingEnabled: false,
  leaderboardVisible: false,
  theme: "default",
  profilePictureIndex: 0,
};
const authUser = {
  id: userId,
  aud: "authenticated",
  role: "authenticated",
  email,
  email_confirmed_at: new Date().toISOString(),
  phone: "",
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: {},
  identities: [{ provider: "email", identity_id: userId }],
  created_at: new Date(Date.now() - 86_400_000).toISOString(),
  updated_at: new Date().toISOString(),
};
const base64urlJson = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const accessToken = `${base64urlJson({ alg: "HS256", typ: "JWT" })}.${base64urlJson({
  iss: "https://synthetic.supabase.invalid/auth/v1",
  sub: userId,
  aud: "authenticated",
  role: "authenticated",
  email,
  iat: nowSeconds,
  exp: nowSeconds + 3_600,
})}.synthetic-signature`;
const cookieName = `sb-${new URL(supabaseUrl).hostname.split(".")[0]}-auth-token`;
const cookieValue = `base64-${base64urlJson({
  access_token: accessToken,
  token_type: "bearer",
  expires_in: 3_600,
  expires_at: nowSeconds + 3_600,
  refresh_token: "synthetic-refresh-token",
  user: authUser,
})}`;
const syntheticAuthorization = `Bearer ${accessToken}`;
const profileCacheKey = `foxiesdeck:auth-profile:v1:${encodeURIComponent(userId)}`;
const profileCache = JSON.stringify({ version: 1, userId, savedAt: Date.now(), profile });
const offlineRetryDraftId = "android-retry-draft-20261207";
const offlineRetryGeneratedCard = {
  language: "de",
  tier: "A1",
  termKind: "word",
  term: "Retrybeispielwort",
  partOfSpeech: "noun",
  pronunciation: "rai-trai-bay-shpeel-vort",
  translations: {
    tr: "örnek sözcük", en: "sample word", de: "Beispielwort", ru: "пример",
    fr: "mot exemple", es: "palabra de ejemplo", it: "parola esempio",
    pt: "palavra de exemplo", nl: "voorbeeldwoord", pl: "przykładowe słowo",
    ar: "كلمة تجريبية", ja: "サンプル語", ko: "샘플 단어", "zh-CN": "示例词",
  },
  examples: [
    { sentence: "Das Retrybeispielwort ist ein Testwort.", translation: "The retry example word is a test word." },
    { sentence: "Sie lernte heute ein Retrybeispielwort.", translation: "She learned a retry example word today." },
  ],
  definitions: {
    tr: "Bir kabul testinde kullanılan örnek sözcük.", en: "A sample word used in an acceptance test.",
    de: "Ein Beispielwort für einen Akzeptanztest.", ru: "Пример слова для приемочного теста.",
    fr: "Un mot exemple pour un test d'acceptation.", es: "Una palabra de ejemplo para una prueba de aceptación.",
    it: "Una parola di esempio per un test di accettazione.", pt: "Uma palavra de exemplo para um teste de aceitação.",
    nl: "Een voorbeeldwoord voor een acceptatietest.", pl: "Przykładowe słowo do testu akceptacyjnego.",
    ar: "كلمة نموذجية لاختبار القبول.", ja: "受け入れテスト用の例の単語。", ko: "인수 테스트에 사용하는 예시 단어.",
    "zh-CN": "用于验收测试的示例词。",
  },
  grammar: [],
};
const supportedLocales = ["tr", "en", "de", "ru", "fr", "es", "it", "pt", "nl", "pl", "ar", "ja", "ko", "zh-CN"];
const profileRow = {
  display_name: profile.displayName,
  preferred_language_code: profile.preferredLanguageCode,
  preferred_ui_locale: profile.preferredUiLocale,
  preferred_tier: profile.preferredTier,
  onboarding_completed: true,
  ai_practice_points: 0,
  chest_points: 0,
  streak_points: 0,
  mission_points: 0,
  quiz_result_points: 0,
  quiz_result_medals: 0,
  game_points: 0,
  gem_points: 0,
  blue_gems: 100,
  green_gems: 0,
  purple_gems: 0,
  push_marketing_enabled: false,
  leaderboard_visible: false,
  theme: "default",
  profile_picture_index: 0,
};

if (!launchIsolatedBrowser) {
  const discovery = await fetch(`${cdpUrl}/json/list`).then((response) => response.json());
  const target = discovery.find((item) => item.type === "page" && isViteAppUrl(item.url));
  if (!target?.webSocketDebuggerUrl) throw new Error("The isolated Vite app WebView is not available through the configured Android CDP port.");
}

let browser;
let testContext;
let testPage;
let storageSnapshot;
let sessionStorageSnapshot = {};
let previousCookies = [];
let previousAppCookies = [];
let authCookieDomains = [];
let learnFlowDiagnostics = null;
let originalViewport;
let landingReadyMs = null;
let landingReadyDocumentMs = null;
let landingDataReady = null;
let landingWaitStrategy = null;
let landingNavigationTiming = null;
let landingReadinessMilestones = [];
let slowConnectionPromptDiagnostics = null;
let landingCpuProfileSummary = null;
let landingProfilerSession = null;
let focusedNetworkProbeSession = null;
let pricingInteractionDiagnostics = null;
let report;
const pageErrors = [];
const browserConsoleErrors = [];
const failedRequests = [];
const focusedRequestInitiators = [];
const apiPaths = [];
const apiResponses = [];
const blockedUnmockedMutationPaths = [];
let profileRequestMocked = false;
let profilePictureUpdateRequest = null;
let profileUpdateRequest = null;
let profileUpdateResult = null;
let leaderboardConsentRequest = null;
let offlineNotesBatchRequest = null;
const profilePreferenceUpdateRequests = [];
const themeUpdateRequests = [];
let missionClaimRequest = null;
let missionClaimResult = null;
let gamePointsRequest = null;
let gamePointsResult = null;

function normalizeAppCookies(cookies) {
  return cookies
    .map(({ name, value, domain, path, httpOnly, secure, sameSite }) => ({
      name,
      value,
      domain,
      path,
      httpOnly,
      secure,
      sameSite,
    }))
    .sort((left, right) => `${left.domain}${left.path}${left.name}`.localeCompare(
      `${right.domain}${right.path}${right.name}`,
    ));
}

async function restoreAppCookies(context) {
  const previousByIdentity = new Map(previousAppCookies.map((cookie) => [
    `${cookie.domain}\n${cookie.path}\n${cookie.name}`,
    JSON.stringify(normalizeAppCookies([cookie])[0]),
  ]));

  for (const cookie of await context.cookies(appUrl)) {
    const identity = `${cookie.domain}\n${cookie.path}\n${cookie.name}`;
    const previous = previousByIdentity.get(identity);
    const current = JSON.stringify(normalizeAppCookies([cookie])[0]);
    if (previous === current) continue;
    await context.clearCookies({ name: cookie.name, domain: cookie.domain, path: cookie.path });
  }

  if (previousAppCookies.length > 0) await context.addCookies(previousAppCookies);
  const restored = await context.cookies(appUrl);
  return JSON.stringify(normalizeAppCookies(restored))
    === JSON.stringify(normalizeAppCookies(previousAppCookies));
}

try {
  let context;
  let page;
  if (launchIsolatedBrowser) {
    browser = await chromium.launch({ headless: true });
    context = await browser.newContext({
      viewport: { width: 412, height: 915 },
      deviceScaleFactor: 1,
      isMobile: true,
      hasTouch: true,
    });
    page = await context.newPage();
  } else {
    browser = await chromium.connectOverCDP(cdpUrl);
    context = browser.contexts()[0];
    page = context?.pages().find((item) => isViteAppUrl(item.url()));
  }
  if (!context || !page) throw new Error("Could not attach to the requested Vite test page.");
  testContext = context;
  testPage = page;
  if (requestedSurfaceTest === "free-card-limit-touch") {
    focusedNetworkProbeSession = await context.newCDPSession(page);
    await focusedNetworkProbeSession.send("Network.enable");
    focusedNetworkProbeSession.on("Network.requestWillBeSent", (event) => {
      try {
        const url = new URL(event.request.url);
        if (!/^\/pricing-subscription-menu-frames-v2\/-\d+\.webp$/u.test(url.pathname)) return;
        focusedRequestInitiators.push({
          requestId: event.requestId,
          documentURL: event.documentURL,
          url: url.pathname,
          initiator: event.initiator,
          redirectResponse: event.redirectResponse
            ? { status: event.redirectResponse.status, url: new URL(event.redirectResponse.url).pathname }
            : null,
        });
      } catch {}
    });
    focusedNetworkProbeSession.on("Network.loadingFailed", (event) => {
      if (!focusedRequestInitiators.some((entry) => entry.requestId === event.requestId)) return;
      const entry = focusedRequestInitiators.find((candidate) => candidate.requestId === event.requestId);
      if (entry) Object.assign(entry, { loadingError: event.errorText, canceled: event.canceled ?? false });
    });
  }

  const cookies = await context.cookies(appUrl);
  previousAppCookies = cookies;
  previousCookies = cookies.filter((item) => item.name === cookieName);
  storageSnapshot = launchIsolatedBrowser ? {} : await page.evaluate(() => Object.fromEntries(
    Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))
      .filter((key) => key !== null)
      .map((key) => [key, localStorage.getItem(key)]),
  ));
  sessionStorageSnapshot = launchIsolatedBrowser ? {} : await page.evaluate(() => Object.fromEntries(
    Array.from({ length: sessionStorage.length }, (_, index) => sessionStorage.key(index))
      .filter((key) => key !== null)
      .map((key) => [key, sessionStorage.getItem(key)]),
  ));

  const routeTransitions = [`${new URL(page.url()).pathname}${new URL(page.url()).search}`];
  let gemCardRemovalMutation = null;
  let customCardGenerationRequest = null;
  let customCardCreationRequest = null;
  let askChatRequest = null;
  let aiPracticeChatRequest = null;
  let aiPracticeScoreRequest = null;
  const aiPracticeScoreRequests = [];
  const offlineRetryRequestKeys = [];
  let offlineRetryResponseDropped = false;
  let offlineRetrySucceeded = false;
  const missionClaimSeedCardIds = [
    "de:A1:word:apple:noun",
    "de:A1:word:book:noun",
    "de:A1:word:car:noun",
    "de:A1:word:card:noun",
    "de:A1:word:carrot:noun",
  ];
  let syntheticInventory = requestedSurfaceTest === "free-card-limit-touch"
    ? Array.from({ length: 50 }, (_, index) => ({
      cardId: `de:A1:word:limit-fixture-${index}:noun`,
      status: "active",
      correctCount: 0,
      addedAt: new Date(Date.now() - index * 1_000).toISOString(),
    }))
    : requestedSurfaceTest === "learned-review-intro-touch"
    ? [{ cardId: "de:A1:word:apple:noun", status: "learned", correctCount: 2, addedAt: new Date().toISOString(), learnedAt: new Date().toISOString() }]
    : requestedSurfaceTest === "mission-claim-touch"
    ? missionClaimSeedCardIds.map((cardId, index) => ({
      cardId,
      status: "active",
      correctCount: 0,
      addedAt: new Date(Date.now() - index * 1_000).toISOString(),
    }))
    : requestedSurfaceTest === "quiz-worker-timing" || requestedSurfaceTest === "quiz-first-answer-touch"
      ? [{ cardId: "de:A1:word:apple:noun", status: "active", correctCount: 0, addedAt: new Date().toISOString() }]
      : [];
  let syntheticAttempts = [];
  let imageNormalizationRequest = null;
  let imageTextTranslationRequest = null;
  let imageTranslationSaveRequest = null;
  const syntheticImageTranslations = [];
  const imageTextTranslationFixture = {
    sentences: [{
      source: "Das ist ein synthetischer Test.",
      translation: "This is a synthetic test.",
      separators: ["text"],
    }],
  };
  let inventoryAddMutation = null;
  let inventoryBatchMutation = null;
  page.on("pageerror", (error) => pageErrors.push({ message: error.message, stack: error.stack ?? null }));
  page.on("console", (message) => {
    if (message.type() === "error") browserConsoleErrors.push(message.text().slice(0, 300));
  });
  page.on("requestfailed", (request) => {
    try {
      failedRequests.push({
        path: new URL(request.url()).pathname,
        error: request.failure()?.errorText ?? "unknown",
      });
    } catch {
      failedRequests.push({ path: "[invalid-url]", error: "unknown" });
    }
  });
  page.on("response", (response) => {
    try {
      const url = new URL(response.url());
      if (!isAppApiPath(url)) return;
      apiResponses.push({
        method: response.request().method(),
        path: url.pathname,
        status: response.status(),
      });
    } catch {}
  });
  page.on("framenavigated", (frame) => {
    if (frame !== page.mainFrame()) return;
    const url = new URL(frame.url());
    routeTransitions.push(`${url.pathname}${url.search}`);
  });
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === supabaseHost) {
      if (route.request().method() === "OPTIONS") {
        return route.fulfill({
          status: 204,
          headers: {
            "access-control-allow-origin": appOrigin,
            "access-control-allow-credentials": "true",
            "access-control-allow-headers": "apikey,authorization,content-type,x-client-info,prefer,accept-profile,content-profile",
            "access-control-allow-methods": "GET,POST,OPTIONS",
          },
        });
      }
      if (url.pathname === "/rest/v1/user_profiles") {
        if (route.request().headers().authorization !== syntheticAuthorization) {
          return route.fulfill({
            status: 401,
            contentType: "application/json",
            headers: { "access-control-allow-origin": appOrigin },
            body: JSON.stringify({ message: "synthetic_session_required" }),
          });
        }
        profileRequestMocked = true;
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          headers: {
            "access-control-allow-origin": appOrigin,
            "access-control-allow-credentials": "true",
          },
          body: JSON.stringify(profileRow),
        });
      }
      if (url.pathname === "/auth/v1/user") {
        if (route.request().headers().authorization !== syntheticAuthorization) {
          return route.fulfill({
            status: 401,
            contentType: "application/json",
            headers: { "access-control-allow-origin": appOrigin },
            body: JSON.stringify({ message: "synthetic_session_required" }),
          });
        }
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          headers: { "access-control-allow-origin": appOrigin },
          body: JSON.stringify(authUser),
        });
      }
      if (url.pathname === "/auth/v1/token"
        && url.searchParams.get("grant_type") === "refresh_token"
        && route.request().method() === "POST") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          headers: { "access-control-allow-origin": appOrigin },
          body: JSON.stringify({
            access_token: accessToken,
            token_type: "bearer",
            expires_in: 3_600,
            expires_at: nowSeconds + 3_600,
            refresh_token: "synthetic-refresh-token",
            user: authUser,
          }),
        });
      }
      return route.abort("blockedbyclient");
    }

    if (isAppApiPath(url)) {
      apiPaths.push(url.pathname);
      let responseStatus = null;
      let responseContentType = "application/json";
      let responseBodyOverride = null;
      let body = { status: "error", message: "isolated_test_mock" };
      if ((url.pathname.endsWith("/analytics/events") || url.pathname === "/api/analytics/events")
        && route.request().method() === "POST") {
        // Best-effort analytics routes intentionally return 204 in production;
        // do not turn their traffic into noisy synthetic 503s in UI probes.
        responseStatus = 204;
        body = null;
      } else if (url.pathname.endsWith("/analytics/sessions")
        && route.request().method() === "POST") {
        responseStatus = 204;
        body = null;
      } else if (url.pathname.endsWith("/quiz/validate-answer")
        && route.request().method() === "POST") {
        body = { accepted: false };
      } else if (url.pathname === "/api/mobile/v1/bootstrap"
        && route.request().method() === "GET"
        && ["quiz-worker-timing", "quiz-first-answer-touch", "mission-claim-touch", "word-challenge-complete-level-touch", "memory-game-complete-level-touch", "word-match-incorrect-pair-touch", "word-match-complete-level-touch", "games-launch-touch", "word-challenge-answer-touch", "custom-card-create-touch", "missions-panel-touch", "daily-streak-calendar-touch", "leaderboard-consent-touch", "learned-review-intro-touch", "ai-practice-chat-touch", "free-card-limit-touch", "account-settings-touch", "profile-picture-picker-touch", "landing-language-selection-touch", "android-back-to-landing", "image-translate-gallery-submit-touch", "card-swipe-add-touch", "pricing-details-touch", "card-group-open-diagnostic"].includes(requestedSurfaceTest)) {
        // These focused probes use a synthetic authenticated account. The
        // dashboard's daily-streak client may request bootstrap in parallel;
        // return its real consumer contract instead of the generic 503 mock.
        body = {
          schemaVersion: 2,
          authenticated: true,
          currentStreak: 0,
          streakDates: [],
        };
      } else if (url.pathname.endsWith("/inventory")) {
        body = { status: "success", message: "", data: { cards: syntheticInventory, attempts: syntheticAttempts } };
      } else if (url.pathname.endsWith("/offline/reachability")) {
        body = { available: true };
      } else if (url.pathname.endsWith("/custom-card-limit") && route.request().method() === "POST") {
        body = { status: "success", message: "", data: null };
      } else if (url.pathname.endsWith("/cards/normalize-image") && route.request().method() === "POST") {
        const requestBytes = route.request().postDataBuffer() ?? Buffer.alloc(0);
        const requestContentType = route.request().headers()["content-type"] ?? "";
        imageNormalizationRequest = {
          contentType: requestContentType,
          byteLength: requestBytes.length,
          fixtureFilenameObserved: requestBytes.includes(Buffer.from(imageTranslateFixtureName)),
        };
        body = {
          dataUrl: imageTranslateNormalizedFixtureDataUrl,
          name: imageTranslateFixtureName,
        };
      } else if (url.pathname.endsWith("/cards/image-text-translate") && route.request().method() === "POST") {
        imageTextTranslationRequest = route.request().postDataJSON();
        body = imageTextTranslationFixture;
      } else if (url.pathname.endsWith("/image-translations") && route.request().method() === "POST") {
        const imageTranslationAction = route.request().postDataJSON();
        if (imageTranslationAction.action === "count") {
          body = { success: true, data: { totalCount: syntheticImageTranslations.length } };
        } else if (imageTranslationAction.action === "usage") {
          body = { success: true, data: { plan: "basic", used: syntheticImageTranslations.length, limit: null, remaining: null, canUse: true } };
        } else if (imageTranslationAction.action === "list") {
          body = { success: true, data: { translations: [...syntheticImageTranslations], totalCount: syntheticImageTranslations.length } };
        } else if (imageTranslationAction.action === "save") {
          imageTranslationSaveRequest = imageTranslationAction;
          const savedTranslation = {
            id: "f1e7a0c2-9d8b-4a6f-8c31-5e2a7b9d4f60",
            sourceLanguage: imageTranslationAction.sourceLanguage,
            nativeLocale: imageTranslationAction.nativeLocale,
            sentences: imageTranslationAction.sentences,
            createdAt: new Date().toISOString(),
          };
          syntheticImageTranslations.unshift(savedTranslation);
          body = { success: true, data: savedTranslation };
        } else if (imageTranslationAction.action === "delete") {
          const index = syntheticImageTranslations.findIndex((item) => item.id === imageTranslationAction.id);
          if (index >= 0) syntheticImageTranslations.splice(index, 1);
          body = { success: true, data: { id: imageTranslationAction.id } };
        }
      } else if (url.pathname.endsWith("/cards/generate-batch") && route.request().method() === "POST") {
        offlineNotesBatchRequest = route.request().postDataJSON();
        body = { status: "error", message: "synthetic_generation_unavailable" };
      } else if (url.pathname.endsWith("/mutate") && route.request().method() === "POST") {
        const mutation = route.request().postDataJSON();
        let batchResult = null;
        let gemActionResult = null;
        if (mutation.operation === "add_card" && typeof mutation.sourceKey === "string") {
          inventoryAddMutation = { operation: mutation.operation, sourceKey: mutation.sourceKey };
          if (!syntheticInventory.some((item) => item.cardId === mutation.sourceKey)) {
            syntheticInventory.push({
              cardId: mutation.sourceKey,
              status: "active",
              correctCount: 0,
              addedAt: new Date().toISOString(),
            });
          }
        } else if (mutation.operation === "add_cards" && Array.isArray(mutation.sourceKeys)) {
          inventoryBatchMutation = { operation: mutation.operation, sourceKeys: mutation.sourceKeys };
          const addedCardIds = [];
          for (const sourceKey of mutation.sourceKeys) {
            if (typeof sourceKey !== "string" || syntheticInventory.some((item) => item.cardId === sourceKey)) continue;
            syntheticInventory.push({
              cardId: sourceKey,
              status: "active",
              correctCount: 0,
              addedAt: new Date().toISOString(),
            });
            addedCardIds.push(sourceKey);
          }
          batchResult = { addedCardIds, remainingCardIds: [] };
        } else if (mutation.operation === "practice" && typeof mutation.cardId === "string") {
          const card = syntheticInventory.find((item) => item.cardId === mutation.cardId);
          if (card && mutation.isCorrect === true) card.correctCount += 1;
          syntheticAttempts = [{
            id: `synthetic-attempt-${Date.now()}`,
            cardId: mutation.cardId,
            selectedAnswer: typeof mutation.selectedAnswer === "string" ? mutation.selectedAnswer : "",
            correctAnswer: typeof mutation.correctAnswer === "string" ? mutation.correctAnswer : "",
            isCorrect: mutation.isCorrect === true,
            mode: mutation.mode === "learned" ? "learned" : "active",
            createdAt: new Date().toISOString(),
          }, ...syntheticAttempts].slice(0, 100);
        } else if (mutation.operation === "gem_card_action" && mutation.action === "remove") {
          gemCardRemovalMutation = {
            operation: mutation.operation,
            action: mutation.action,
            sourceKey: mutation.sourceKey,
          };
          const cardIndex = syntheticInventory.findIndex((card) => card.cardId === mutation.sourceKey);
          if (cardIndex >= 0 && profile.blueGems >= 40) {
            syntheticInventory.splice(cardIndex, 1);
            profile.blueGems -= 40;
            profileRow.blue_gems = profile.blueGems;
            gemActionResult = {
              status: "success",
              balances: { blue: profile.blueGems, green: profile.greenGems, purple: profile.purpleGems },
            };
          } else {
            gemActionResult = { status: "error", errorCode: "synthetic_gem_remove_rejected" };
          }
        }
        body = gemActionResult ?? {
          status: "success",
          message: "",
          data: {
            cards: syntheticInventory,
            attempts: syntheticAttempts,
            addedCardIds: [],
            remainingCardIds: [],
            ...(batchResult ?? {}),
          },
        };
      } else if (url.pathname.endsWith("/rewards") && route.request().method() === "POST") {
        const rewardRequest = route.request().postDataJSON();
        if (rewardRequest.operation === "game_points") {
          gamePointsRequest = rewardRequest;
          if (Number.isSafeInteger(rewardRequest.level) && rewardRequest.level > 0) {
            // Synthetic server-side persistence mirrors increment_game_points.
            // Level 1 is worth 10 points in the app's game-level rules.
            profile.gamePoints += 10;
            profileRow.game_points = profile.gamePoints;
          }
          gamePointsResult = { status: "success" };
          body = gamePointsResult;
        } else {
          body = {
            success: true,
            awarded: false,
            points: 0,
            balances: { blue: profile.blueGems, green: profile.greenGems, purple: profile.purpleGems },
          };
        }
      } else if (url.pathname.endsWith("/leaderboard/consent") && route.request().method() === "POST") {
        const consent = route.request().postDataJSON();
        leaderboardConsentRequest = consent;
        if (consent.enabled === true) {
          profile.leaderboardVisible = true;
          profileRow.leaderboard_visible = true;
          body = { ok: true, enabled: true };
        } else {
          responseStatus = 400;
          body = { message: "synthetic_invalid_leaderboard_consent" };
        }
      } else if (url.pathname.endsWith("/cards/generate") && route.request().method() === "POST") {
        customCardGenerationRequest = route.request().postDataJSON();
        body = {
          language: "de",
          tier: "A1",
          termKind: "word",
          term: "Vitebeispielwort",
          partOfSpeech: "noun",
          pronunciation: "vite-bay-shpeel-vort",
          translations: { en: "synthetic Vite word", de: "Vitebeispielwort", tr: "sentetik Vite sözcüğü" },
          examples: [{ sentence: "Das Vitebeispielwort ist erfunden.", translation: "The Vite example word is synthetic." }],
          example: "Das Vitebeispielwort ist erfunden.",
          exampleTranslation: "The Vite example word is synthetic.",
          definitions: { en: "A synthetic acceptance-test word.", de: "Ein synthetisches Testwort.", tr: "Sentetik test sözcüğü." },
          grammar: [],
        };
      } else if (url.pathname.endsWith("/ask/chat") && route.request().method() === "POST") {
        askChatRequest = route.request().postDataJSON();
        body = {
          reply: "Synthetic FoxiesDeck reply for isolated Android QA.",
          nativeLanguageCode: "tr",
          learningLanguageCode: "de",
        };
      } else if (url.pathname.endsWith("/ai-practice/chat") && route.request().method() === "POST") {
        aiPracticeChatRequest = route.request().postDataJSON();
        responseStatus = 200;
        responseContentType = "text/plain; charset=utf-8";
        responseBodyOverride = "Synthetic AI Practice reply for isolated Android QA.";
      } else if (url.pathname.endsWith("/ai-practice/score") && route.request().method() === "POST") {
        aiPracticeScoreRequest = route.request().postDataJSON();
        aiPracticeScoreRequests.push(aiPracticeScoreRequest);
        responseStatus = 200;
        body = { points: 0 };
      } else if (url.pathname.endsWith("/custom-card") && route.request().method() === "POST") {
        customCardCreationRequest = route.request().postDataJSON();
        const sourceKey = `custom:${userId}:synthetic-vite-card`;
        const addedAt = new Date().toISOString();
        const vocabularyCard = {
          id: sourceKey,
          sourceKey,
          englishKey: "synthetic Vite word",
          language: "de",
          tier: "A1",
          termKind: "word",
          term: "Vitebeispielwort",
          translation: "synthetic Vite word",
          translations: { en: "synthetic Vite word", de: "Vitebeispielwort", tr: "sentetik Vite sözcüğü" },
          translationMeaningsByLocale: { en: ["synthetic Vite word"], de: ["Vitebeispielwort"], tr: ["sentetik Vite sözcüğü"] },
          pronunciation: "vite-bay-shpeel-vort",
          partOfSpeech: "noun",
          example: "Das Vitebeispielwort ist erfunden.",
          exampleTranslation: "The Vite example word is synthetic.",
          examples: [{ id: `${sourceKey}:example:0`, context: "natural", label: "Natural", sentence: "Das Vitebeispielwort ist erfunden.", translation: "The Vite example word is synthetic.", translations: { en: "The Vite example word is synthetic." } }],
          definitionsByLocale: { en: "A synthetic acceptance-test word.", de: "Ein synthetisches Testwort.", tr: "Sentetik test sözcüğü." },
          grammar: { summary: "", rules: [], details: [] },
          grammarByLocale: {},
        };
        const inventoryCard = { cardId: sourceKey, status: "active", correctCount: 0, addedAt };
        syntheticInventory = [inventoryCard, ...syntheticInventory.filter((card) => card.cardId !== sourceKey)];
        body = {
          status: "success",
          message: "",
          data: { card: inventoryCard, vocabularyCard },
        };
      } else if (url.pathname.endsWith("/cards/offline-create") && route.request().method() === "POST") {
        const request = route.request().postDataJSON();
        const idempotencyKey = request.idempotencyKey;
        offlineRetryRequestKeys.push(typeof idempotencyKey === "string" ? idempotencyKey : "");
        const sourceKey = `custom:${userId}:offline:${idempotencyKey}`;
        let inventoryCard = syntheticInventory.find((card) => card.cardId === sourceKey);
        if (!inventoryCard) {
          inventoryCard = {
            cardId: sourceKey,
            status: "active",
            correctCount: 0,
            addedAt: new Date().toISOString(),
          };
          syntheticInventory.push(inventoryCard);
        }
        const vocabularyCard = {
          id: sourceKey,
          sourceKey,
          englishKey: offlineRetryGeneratedCard.translations.en,
          language: offlineRetryGeneratedCard.language,
          tier: offlineRetryGeneratedCard.tier,
          termKind: offlineRetryGeneratedCard.termKind,
          term: offlineRetryGeneratedCard.term,
          translation: offlineRetryGeneratedCard.translations.en,
          translations: offlineRetryGeneratedCard.translations,
          translationMeaningsByLocale: Object.fromEntries(Object.entries(offlineRetryGeneratedCard.translations)
            .map(([locale, translation]) => [locale, [translation]])),
          pronunciation: offlineRetryGeneratedCard.pronunciation,
          partOfSpeech: offlineRetryGeneratedCard.partOfSpeech,
          example: offlineRetryGeneratedCard.examples[0].sentence,
          exampleTranslation: offlineRetryGeneratedCard.examples[0].translation,
          examples: offlineRetryGeneratedCard.examples.map((example, index) => ({
            id: `${sourceKey}:example:${index}`,
            context: "natural",
            label: "Natural",
            ...example,
            translations: Object.fromEntries(supportedLocales.map((locale) => [locale, example.translation])),
          })),
          definitionsByLocale: offlineRetryGeneratedCard.definitions,
          grammar: { summary: "", rules: offlineRetryGeneratedCard.grammar, details: [] },
          grammarByLocale: Object.fromEntries(supportedLocales.map((locale) => [locale, {
            summary: "",
            rules: offlineRetryGeneratedCard.grammar,
            details: [],
          }])),
        };
        if (offlineRetryRequestKeys.length === 1) {
          // Model a server commit whose response is lost: the same stable key
          // must return the existing card on retry, not create a duplicate.
          offlineRetryResponseDropped = true;
          return route.fulfill({
            status: 503,
            contentType: "application/json",
            body: JSON.stringify({ status: "error", message: "synthetic_response_lost_after_commit" }),
          });
        }
        offlineRetrySucceeded = true;
        body = { status: "success", message: "", data: { card: inventoryCard, vocabularyCard } };
      } else if (url.pathname.endsWith("/custom-cards")) {
        body = { status: "success", message: "", data: [] };
      } else if (url.pathname.endsWith("/auth-actions") && route.request().method() === "POST") {
        const action = route.request().postDataJSON();
        if (action.operation === "update_profile"
          && typeof action.displayName === "string"
          && action.displayName.length <= 80
          && action.preferredLanguageCode === profile.preferredLanguageCode
          && action.preferredUiLocale === profile.preferredUiLocale
          && action.preferredTier === profile.preferredTier
          && typeof action.leaderboardVisible === "boolean") {
          profileUpdateRequest = {
            operation: action.operation,
            displayName: action.displayName,
            preferredLanguageCode: action.preferredLanguageCode,
            preferredUiLocale: action.preferredUiLocale,
            preferredTier: action.preferredTier,
            leaderboardVisible: action.leaderboardVisible,
          };
          profile.displayName = action.displayName;
          profileRow.display_name = action.displayName;
          profileRow.leaderboard_visible = action.leaderboardVisible;
          profileUpdateResult = { status: "success", message: "Profile settings saved." };
          body = profileUpdateResult;
        } else if (action.operation === "update_profile_picture"
          && Number.isInteger(action.profilePictureIndex)
          && action.profilePictureIndex >= 0
          && action.profilePictureIndex < 19) {
          profilePictureUpdateRequest = {
            operation: action.operation,
            profilePictureIndex: action.profilePictureIndex,
          };
          profile.profilePictureIndex = action.profilePictureIndex;
          body = { status: "success", message: "" };
        }
      } else if (url.pathname === "/api/mobile/v1/profile" && route.request().method() === "POST") {
        const preference = route.request().postDataJSON();
        if (["preferred_language_code", "preferred_ui_locale", "theme"].includes(preference.field)
          && typeof preference.value === "string") {
          profilePreferenceUpdateRequests.push({ field: preference.field, value: preference.value });
          if (preference.field === "preferred_language_code") {
            profile.preferredLanguageCode = preference.value;
            profileRow.preferred_language_code = preference.value;
          } else if (preference.field === "preferred_ui_locale") {
            profile.preferredUiLocale = preference.value;
            profileRow.preferred_ui_locale = preference.value;
          } else {
            themeUpdateRequests.push({ field: preference.field, value: preference.value });
            profile.theme = preference.value;
            profileRow.theme = preference.value;
          }
          body = { status: "success" };
        }
      } else if (url.pathname === "/api/mobile/v1/missions" && route.request().method() === "GET") {
        const missionClaimed = missionClaimResult?.status === "success";
        body = requestedSurfaceTest === "mission-claim-touch"
          ? {
            status: "success",
            missions: [{
              missionId: "add_cards_1",
              progress: 5,
              status: missionClaimed ? "claimed" : "waiting",
              claimedAt: missionClaimed ? new Date().toISOString() : null,
              requirement: 5,
              definition: {
                id: "add_cards_1",
                index: 0,
                type: "add_cards",
                requirement: 5,
                reward: { kind: "chest", tier: "wood" },
              },
            }],
          }
          : {
            status: "success",
            missions: [{
              missionId: "add_cards_1",
              progress: 0,
              status: "locked",
              claimedAt: null,
              requirement: 5,
              definition: {
                id: "add_cards_1",
                index: 0,
                type: "add_cards",
                requirement: 5,
                reward: { kind: "chest", tier: "wood" },
              },
            }],
          };
      } else if (url.pathname === "/api/mobile/v1/missions" && route.request().method() === "POST") {
        missionClaimRequest = route.request().postDataJSON();
        if (missionClaimRequest.missionId === "add_cards_1") {
          missionClaimResult = {
            status: "success",
            reward: { kind: "chest", tier: "wood" },
            points: 20,
            chestTier: "wood",
            missionPoints: 25,
            chestPoints: 20,
            gemRewards: [{ type: "blue", amount: 3 }],
            balances: { blue: 103, green: 0, purple: 0 },
            blueGems: 103,
            greenGems: 0,
            purpleGems: 0,
          };
          profile.missionPoints = 25;
          profileRow.mission_points = 25;
          profile.chestPoints = 20;
          profileRow.chest_points = 20;
          profile.blueGems = 103;
          profileRow.blue_gems = 103;
          body = missionClaimResult;
        }
      } else if (url.pathname.endsWith("/subscription")) {
        body = {
          status: "success",
          message: "",
          data: {
            plan: "free",
            effectivePlan: "free",
            status: "inactive",
            provider: "google_play",
            limits: { activeCards: 50, learnedCards: 50, aiDaily: 10, aiMonthly: 200 },
            customerPortalUrl: null,
            endsAt: null,
          },
        };
      } else if (url.pathname.endsWith("/leaderboard")) {
        const canViewLeaderboard = profile.leaderboardVisible === true;
        body = {
          mode: "points",
          viewer: {
            userId,
            position: 1,
            pointsPosition: 1,
            streakPosition: 1,
            medalsPosition: 1,
            displayName: profile.displayName,
            totalPoints: 0,
            streak: 0,
            medals: 0,
            leaderboardVisible: canViewLeaderboard,
          },
          entries: canViewLeaderboard ? [{
            userId,
            position: 1,
            displayName: profile.displayName,
            profilePictureIndex: profile.profilePictureIndex,
            totalPoints: 0,
            streak: 0,
            medals: 0,
            rankIcon: "trophy",
            isViewer: true,
          }] : [],
          canViewLeaderboard,
        };
      }
      return route.fulfill({
        status: responseStatus ?? (body.status === "error" ? 503 : 200),
        ...(responseStatus === 204 ? {} : {
          contentType: responseContentType,
          body: responseBodyOverride ?? JSON.stringify(body),
        }),
      });
    }

    if (url.origin !== appOrigin) return route.abort("blockedbyclient");
    if (["POST", "PUT", "PATCH", "DELETE"].includes(route.request().method().toUpperCase())) {
      blockedUnmockedMutationPaths.push({ method: route.request().method(), path: url.pathname });
      return route.abort("blockedbyclient");
    }
    return route.continue();
  });
  await page.addInitScript(({ captureLandingReadiness, captureQuizRouting, forceWordChallengeTrueItems }) => {
    if (forceWordChallengeTrueItems) Math.random = () => 0.999999;
    const records = [];
    Object.defineProperty(window, "__foxiesDeckAndroidQuizLongTasks", {
      configurable: false,
      value: records,
    });
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          records.push({ startTime: entry.startTime, duration: entry.duration });
        }
      }).observe({ type: "longtask", buffered: true });
    } catch {}

    if (captureQuizRouting) {
      const events = [];
      let lastDomSignature = "";
      const snapshot = (kind, details = {}) => {
        const inventory = (() => {
          try {
            const persisted = JSON.parse(localStorage.getItem("foxiesdeck:v3") ?? "null");
            const cards = Array.isArray(persisted?.state?.cards) ? persisted.state.cards : [];
            return {
              count: cards.length,
              cards: cards.slice(0, 5).map(({ cardId, status, correctCount }) => ({ cardId, status, correctCount })),
            };
          } catch {
            return { count: null, cards: [] };
          }
        })();
        const reactComponents = (() => {
          if (!location.pathname.endsWith("/learn")) return [];
          const target = document.querySelector("[data-quiz-count-selection]")
            ?? document.querySelector("[data-quiz-presentation-selection]")
            ?? document.querySelector("[data-learn-phase]")
            ?? document.querySelector("[data-learn-page]");
          if (!target) return [];
          const fiberKey = Object.keys(target).find((key) => key.startsWith("__reactFiber$"));
          let fiber = fiberKey ? target[fiberKey] : null;
          const summarize = (value) => {
            if (value === null || ["string", "number", "boolean"].includes(typeof value)) return value;
            if (Array.isArray(value)) return { arrayLength: value.length, first: value.slice(0, 3).map((item) =>
              item && typeof item === "object"
                ? { cardId: item.cardId ?? null, id: item.id ?? null, status: item.status ?? null }
                : item,
            ) };
            if (typeof value === "function") return "[function]";
            if (typeof value === "object") {
              const keys = Object.keys(value).slice(0, 12);
              const summary = { keys };
              if (Array.isArray(value.cards)) summary.cards = summarize(value.cards);
              if (typeof value.current === "string" || value.current === null) summary.current = value.current;
              return summary;
            }
            return typeof value;
          };
          const components = [];
          for (let depth = 0; fiber && depth < 24; depth += 1, fiber = fiber.return) {
            const props = fiber.memoizedProps;
            const type = fiber.elementType ?? fiber.type;
            if (typeof type !== "function" || !props || typeof props !== "object") continue;
            const propSummary = {};
            for (const key of ["initialMode", "initialLanguage", "mode", "language", "selectedMode", "phase", "onPhaseChange"]) {
              if (key in props) propSummary[key] = typeof props[key] === "function" ? "[function]" : props[key];
            }
            const hooks = [];
            let hook = fiber.memoizedState;
            for (let index = 0; hook && index < 28; index += 1, hook = hook.next) {
              hooks.push(summarize(hook.memoizedState));
            }
            components.push({ name: type.displayName ?? type.name ?? "[anonymous]", props: propSummary, hooks });
          }
          return components;
        })();
        events.push({
          kind,
          elapsedMs: Math.round(performance.now()),
          route: `${location.pathname}${location.search}`,
          learnPhase: document.querySelector("[data-learn-phase]")?.getAttribute("data-learn-phase") ?? null,
          quizSurface: [
            "[data-quiz-presentation-selection]",
            "[data-quiz-count-selection]",
            "[data-quiz-question-content]",
          ].filter((selector) => document.querySelector(selector) !== null),
          landingVisible: Boolean(document.querySelector("[data-mobile-landing-dashboard]")),
          inventory,
          reactComponents,
          ...details,
        });
      };
      Object.defineProperty(window, "__foxiesDeckQuizRoutingDiagnostics", { configurable: false, value: events });
      for (const method of ["pushState", "replaceState"]) {
        const original = history[method].bind(history);
        history[method] = function (...args) {
          const result = original(...args);
          snapshot(`history.${method}`, {
            requestedUrl: args[2] == null ? null : String(args[2]),
            stack: new Error().stack?.split("\n").slice(0, 9).join("\n") ?? null,
          });
          return result;
        };
      }
      window.addEventListener("popstate", () => snapshot("popstate"));
      const observeLearnDom = () => {
        if (!document.documentElement) return;
        const observer = new MutationObserver(() => {
          const signature = JSON.stringify({
            route: `${location.pathname}${location.search}`,
            phase: document.querySelector("[data-learn-phase]")?.getAttribute("data-learn-phase") ?? null,
            presentation: Boolean(document.querySelector("[data-quiz-presentation-selection]")),
            count: Boolean(document.querySelector("[data-quiz-count-selection]")),
            question: Boolean(document.querySelector("[data-quiz-question-content]")),
            landing: Boolean(document.querySelector("[data-mobile-landing-dashboard]")),
          });
          if (signature === lastDomSignature) return;
          lastDomSignature = signature;
          snapshot("dom-state");
        });
        observer.observe(document.documentElement, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ["data-learn-phase", "data-quiz-presentation-selection", "data-quiz-count-selection"],
        });
      };
      if (document.documentElement) observeLearnDom();
      else document.addEventListener("DOMContentLoaded", observeLearnDom, { once: true });
    }

    if (captureLandingReadiness) {
      const readinessEvents = [];
      Object.defineProperty(window, "__foxiesDeckAndroidLandingReadinessEvents", { configurable: false, value: readinessEvents });
      const isPainted = (element) => {
        if (!element) return false;
        const rect = element.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0 || rect.bottom <= 0 || rect.top >= innerHeight) return false;
        for (let current = element; current; current = current.parentElement) {
          const style = getComputedStyle(current);
          if (style.display === "none" || style.visibility === "hidden"
            || style.contentVisibility === "hidden" || Number.parseFloat(style.opacity || "1") <= 0.01
            || current.getAttribute("aria-hidden") === "true" || current.hasAttribute("inert")) return false;
        }
        return true;
      };
      const captureReadiness = (phase) => {
        const gateway = document.querySelector("[data-mobile-auth-gateway]");
        const dashboard = document.querySelector("[data-mobile-landing-dashboard]");
        const gatewayAction = gateway?.querySelector("button:not(:disabled),a[href],input:not(:disabled)");
        const dashboardAction = dashboard?.querySelector("button:not(:disabled),a[href],input:not(:disabled)");
        readinessEvents.push({
          phase,
          documentElapsedMs: Math.round(performance.now()),
          nativeLandingReady: window.__foxiesDeckNativeLandingReady === true,
          authGatewayPresent: Boolean(gateway),
          authGatewayActionPainted: isPainted(gatewayAction),
          dashboardPresent: Boolean(dashboard),
          dashboardPainted: isPainted(dashboard),
          dashboardActionPainted: isPainted(dashboardAction),
          longTaskCount: window.__foxiesDeckAndroidQuizLongTasks?.length ?? 0,
        });
      };
      let nativeLandingReady = false;
      Object.defineProperty(window, "__foxiesDeckNativeLandingReady", {
        configurable: true,
        get: () => nativeLandingReady,
        set: (value) => {
          nativeLandingReady = value === true;
          if (nativeLandingReady) {
            captureReadiness("native_landing_ready_set");
            requestAnimationFrame(() => requestAnimationFrame(() => captureReadiness("native_landing_ready_two_frames")));
          }
        },
      });
      const milestones = [];
      const pushMilestones = Array.prototype.push;
      milestones.push = function (...items) {
        const result = pushMilestones.apply(this, items);
        if (items.some((item) => item?.name === "screen_interactive")) captureReadiness("screen_interactive");
        return result;
      };
      Object.defineProperty(window, "__foxiesDeckVitePocMilestones", { configurable: false, value: milestones });
      let dashboardDomObserved = false;
      const readinessObserver = new MutationObserver(() => {
        if (dashboardDomObserved || !document.querySelector("[data-mobile-landing-dashboard]")) return;
        dashboardDomObserved = true;
        captureReadiness("dashboard_dom_inserted");
        requestAnimationFrame(() => requestAnimationFrame(() => captureReadiness("dashboard_dom_inserted_two_frames")));
        readinessObserver.disconnect();
      });
      const observeDocumentTree = () => {
        if (!document.documentElement) return false;
        readinessObserver.observe(document.documentElement, { childList: true, subtree: true });
        return true;
      };
      if (!observeDocumentTree()) {
        document.addEventListener("DOMContentLoaded", observeDocumentTree, { once: true });
      }
      document.addEventListener("DOMContentLoaded", () => captureReadiness("dom_content_loaded"), { once: true });
    }

    const workers = [];
    Object.defineProperty(window, "__foxiesDeckAndroidQuizWorkers", {
      configurable: false,
      value: workers,
    });
    const NativeWorker = window.Worker;
    if (NativeWorker) {
      window.Worker = new Proxy(NativeWorker, {
        construct(target, argumentsList, newTarget) {
          const worker = Reflect.construct(target, argumentsList, newTarget);
          const startedAt = performance.now();
          const record = {
            script: String(argumentsList[0] ?? ""),
            createdAt: startedAt,
            messages: [],
            errors: [],
          };
          workers.push(record);
          worker.addEventListener("message", (event) => {
            const data = event.data;
        record.messages.push({
          elapsedMs: Math.round(performance.now() - startedAt),
          ready: data?.ready === true,
          readyAtMs: Number.isFinite(data?.readyAt) ? Math.round(data.readyAt) : null,
          catalogReady: data?.catalogReady === true,
          catalogLoadMs: Number.isFinite(data?.catalogLoadMs) ? Math.round(data.catalogLoadMs) : null,
          catalogCardCount: Number.isSafeInteger(data?.catalogCardCount) ? data.catalogCardCount : null,
          catalogContentLength: data?.catalogContentLength ?? null,
          catalogManifestContentLength: data?.catalogManifestContentLength ?? null,
          catalogAssets: Array.isArray(data?.catalogAssets) ? data.catalogAssets : null,
          candidateDiagnostics: data?.candidateDiagnostics ?? null,
          poolComplete: data?.poolComplete === true,
          poolBuildMs: Number.isFinite(data?.poolBuildMs) ? Math.round(data.poolBuildMs) : null,
          poolStages: data?.poolStages && typeof data.poolStages === "object" ? data.poolStages : null,
          firstQuestionBuildMs: Number.isFinite(data?.firstQuestionBuildMs)
            ? Math.round(data.firstQuestionBuildMs)
            : null,
          firstQuestionType: typeof data?.firstQuestionType === "string" ? data.firstQuestionType : null,
          complete: data?.complete === true,
              error: typeof data?.error === "string",
              hasUpdate: Boolean(data?.update),
              regularItems: Array.isArray(data?.update?.regularItems) ? data.update.regularItems.length : null,
              totalCandidates: Number.isSafeInteger(data?.totalCandidateCount)
                ? data.totalCandidateCount
                : data?.update?.totalCandidateCount ?? null,
              metadataReady: Boolean(data?.update?.metadata),
            });
          });
          worker.addEventListener("error", (event) => {
            record.errors.push({ elapsedMs: Math.round(performance.now() - startedAt), message: event.message });
          });
          return worker;
        },
      });
    }
  }, {
    captureLandingReadiness: requestedSurfaceTest === "landing-readiness-only",
    captureQuizRouting: requestedSurfaceTest === "quiz-worker-timing" || requestedSurfaceTest === "quiz-first-answer-touch",
    forceWordChallengeTrueItems: requestedSurfaceTest === "word-challenge-complete-level-touch",
  });

  authCookieDomains = [...new Set([
    ...previousCookies.map((cookie) => cookie.domain),
    new URL(appOrigin).hostname,
  ])];
  for (const domain of authCookieDomains) {
    await context.clearCookies({ name: cookieName, domain });
  }
  await context.addCookies([{
    name: cookieName,
    value: cookieValue,
    domain: new URL(appOrigin).hostname,
    path: "/",
    httpOnly: false,
    secure: new URL(appOrigin).protocol === "https:",
    sameSite: "Lax",
  }]);
  const seedSyntheticStorage = ({ cacheKey, cacheValue, seedGameProgress, seedLearnedReviewIntro, seedCardDrawFilters, seedQuizInventory, quizInventory, quizOwnerUserId }) => {
    localStorage.setItem(cacheKey, cacheValue);
    localStorage.setItem("foxiesdeck:locale", "en");
    // The emulator may retain a guest's previous landing-language selection.
    // This synthetic profile owns a German card, so align the test selection.
    localStorage.setItem("foxiesdeck:landing-card-language", "de");
    if (seedQuizInventory) {
      localStorage.setItem("foxiesdeck:v3", JSON.stringify({
        state: {
          cards: quizInventory,
          attempts: [],
          ownerUserId: quizOwnerUserId,
        },
        version: 0,
      }));
    }
    if (seedLearnedReviewIntro) {
      localStorage.setItem("foxiesdeck:local-card-study:v1", JSON.stringify({
        state: { cards: {}, learnedReviewIntroSeen: false },
        version: 0,
      }));
    }
    if (seedCardDrawFilters) {
      localStorage.setItem("foxiesdeck:card-draw-filters:v1", JSON.stringify({ language: "de", tier: "A1" }));
    }
    if (seedGameProgress) {
      const defaultProgress = { currentLevel: 1, bestLevel: 0, totalPoints: 0 };
      localStorage.setItem("foxiesdeck:games:progress", JSON.stringify({
        state: {
          progress: {
            memory: defaultProgress,
            wordChallenge: defaultProgress,
            wordMatch: defaultProgress,
          },
          selectedLanguage: "de",
        },
        version: 0,
      }));
    }
  };
  const syntheticStorage = {
    cacheKey: profileCacheKey,
    cacheValue: profileCache,
    seedGameProgress: ["word-challenge-complete-level-touch", "memory-game-complete-level-touch", "word-match-incorrect-pair-touch", "word-match-complete-level-touch"].includes(requestedSurfaceTest),
    seedLearnedReviewIntro: requestedSurfaceTest === "learned-review-intro-touch",
    seedCardDrawFilters: requestedSurfaceTest === "free-card-limit-touch",
    seedQuizInventory: requestedSurfaceTest === "quiz-worker-timing" || requestedSurfaceTest === "quiz-first-answer-touch",
    quizInventory: syntheticInventory,
    quizOwnerUserId: userId,
  };
  if (launchIsolatedBrowser) await page.addInitScript(seedSyntheticStorage, syntheticStorage);
  else await page.evaluate(seedSyntheticStorage, syntheticStorage);
  if (requestedSurfaceTest === "landing-readiness-only"
    && process.env.FOXIESDECK_CAPTURE_LANDING_CPU_PROFILE === "1") {
    landingProfilerSession = await context.newCDPSession(page);
    await landingProfilerSession.send("Profiler.enable");
    await landingProfilerSession.send("Profiler.setSamplingInterval", { interval: 1_000 });
    await landingProfilerSession.send("Profiler.start");
  }
  const landingNavigationStartedAt = Date.now();
  await page.goto(appUrl, { waitUntil: "commit", timeout: 25_000 });
  landingWaitStrategy = "native-landing-ready signal + painted dashboard + painted account action";
  await page.evaluate(() => {
    window.__foxiesDeckLandingReadinessGateTransitions = [];
    window.__foxiesDeckLandingReadinessGateLast = {};
  });
  await page.waitForFunction(() => {
    const dashboard = document.querySelector("[data-mobile-landing-dashboard]");
    const accountAction = document.querySelector('button[aria-haspopup="menu"]');
    const isPainted = (element) => {
      if (!(element instanceof HTMLElement)) return false;
      const rect = element.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0 || rect.bottom <= 0 || rect.top >= innerHeight) return false;
      for (let current = element; current; current = current.parentElement) {
        const style = getComputedStyle(current);
        if (style.display === "none" || style.visibility === "hidden"
          || Number.parseFloat(style.opacity || "1") <= 0.01
          || current.getAttribute("aria-hidden") === "true" || current.hasAttribute("inert")) return false;
      }
      return true;
    };
    const gates = {
      nativeLandingReady: window.__foxiesDeckNativeLandingReady === true,
      authGatewayAbsent: !document.querySelector("[data-mobile-auth-gateway]"),
      dashboardPainted: isPainted(dashboard),
      accountActionFound: Boolean(accountAction),
      accountActionPainted: isPainted(accountAction),
    };
    const last = window.__foxiesDeckLandingReadinessGateLast;
    const transitions = window.__foxiesDeckLandingReadinessGateTransitions;
    for (const [gate, ready] of Object.entries(gates)) {
      if (last[gate] !== ready) {
        transitions.push({ gate, ready, documentElapsedMs: Math.round(performance.now()) });
        last[gate] = ready;
      }
    }
    const allReady = Object.values(gates).every(Boolean);
    if (last.allReady !== allReady) {
      transitions.push({ gate: "allReady", ready: allReady, documentElapsedMs: Math.round(performance.now()) });
      last.allReady = allReady;
    }
    return allReady;
  }, undefined, { timeout: landingReadyTimeoutMs, polling: 100 });
  landingReadyMs = Date.now() - landingNavigationStartedAt;
  landingReadyDocumentMs = await page.evaluate(() => Math.round(performance.now()));
  if (requestedSurfaceTest === "card-swipe-add-touch") {
    landingWaitStrategy += " + local-data-ready + synthetic-user-identity";
    landingDataReady = await page.waitForFunction((expectedUserId) => (
      window.__foxiesDeckNativeLandingDataReady === true
      && localStorage.getItem("foxiesdeck:last-auth-user-id:v1") === expectedUserId
    ), userId, { timeout: 25_000, polling: 100 }).then(() => true).catch(() => false);
  }
  const landingStartupMetrics = await page.evaluate(() => {
    const entry = performance.getEntriesByType("navigation")[0];
    return {
      navigationTiming: entry ? {
        domInteractiveMs: Math.round(entry.domInteractive),
        domContentLoadedMs: Math.round(entry.domContentLoadedEventEnd),
        loadEventMs: Math.round(entry.loadEventEnd),
      } : null,
      readinessMilestones: window.__foxiesDeckVitePocMilestones ?? [],
    };
  });
  landingNavigationTiming = landingStartupMetrics.navigationTiming;
  landingReadinessMilestones = landingStartupMetrics.readinessMilestones;
  if (landingProfilerSession) {
    try {
      const { profile } = await landingProfilerSession.send("Profiler.stop");
      landingCpuProfileSummary = summarizeCpuProfile(profile);
    } catch (profileError) {
      landingCpuProfileSummary = {
        error: profileError instanceof Error ? profileError.message : String(profileError),
      };
    }
    await landingProfilerSession.send("Profiler.disable").catch(() => undefined);
    await landingProfilerSession.detach().catch(() => undefined);
    landingProfilerSession = null;
  }
  if (requestedSurfaceTest === "landing-readiness-only") {
    const landingReadinessTrace = await page.evaluate((cpuProfileSummary) => {
      const dashboard = document.querySelector("[data-mobile-landing-dashboard]");
      const dashboardRect = dashboard?.getBoundingClientRect();
      const dashboardStyle = dashboard ? getComputedStyle(dashboard) : null;
      const milestones = window.__foxiesDeckVitePocMilestones ?? [];
      const readinessEvents = window.__foxiesDeckAndroidLandingReadinessEvents ?? [];
      const screenInteractiveState = readinessEvents.find((event) => event.phase === "screen_interactive") ?? null;
      const longTasks = window.__foxiesDeckAndroidQuizLongTasks ?? [];
      const resources = performance.getEntriesByType("resource")
        .map((entry) => ({
          path: new URL(entry.name, location.href).pathname,
          startMs: Math.round(entry.startTime),
          durationMs: Math.round(entry.duration),
          transferSize: entry.transferSize,
          encodedBodySize: entry.encodedBodySize,
          initiatorType: entry.initiatorType,
        }))
        .filter((entry) => entry.path.startsWith("/_vite-poc/") || entry.path.startsWith("/api/mobile/v1/"));
      return {
        route: `${location.pathname}${location.search}`,
        nativeLandingReady: window.__foxiesDeckNativeLandingReady === true,
        authGatewayPresentAtCapture: Boolean(document.querySelector("[data-mobile-auth-gateway]")),
        dashboard: dashboard ? {
          display: dashboardStyle?.display,
          visibility: dashboardStyle?.visibility,
          opacity: dashboardStyle?.opacity,
          rect: dashboardRect?.toJSON() ?? null,
          hasVisibleAction: Boolean(Array.from(dashboard.querySelectorAll("button:not(:disabled),a[href],input:not(:disabled)"))
            .some((element) => element.getClientRects().length > 0)),
        } : null,
        milestones,
        readinessEvents,
        gateTransitions: window.__foxiesDeckLandingReadinessGateTransitions ?? [],
        screenInteractiveState,
        reactProfiles: window.__foxiesDeckVitePocReactProfiles ?? [],
        cpuProfile: cpuProfileSummary,
        longTasks,
        resourceSummary: {
          count: resources.length,
          longOrLarge: resources.filter((entry) => entry.durationMs >= 1_000 || entry.transferSize >= 64 * 1_024)
            .sort((left, right) => right.durationMs - left.durationMs)
            .slice(0, 20),
        },
      };
    }, landingCpuProfileSummary);
    await page.screenshot({ path: screenshotPath, fullPage: false });
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      classification: "diagnostic-only; does not count as a feature acceptance",
      interactionMethod: "no interaction; reads browser/React readiness instrumentation and DOM visibility",
      landingReadyMs,
      landingNavigationTiming,
      landingReadinessTrace,
      mockedProfileRequest: profileRequestMocked,
      apiResponses,
      pageErrors,
      screenshotPath: path.relative(root, screenshotPath),
      pass: Boolean(landingReadinessTrace.milestones.some((item) => item.name === "screen_interactive")
        && landingReadinessTrace.dashboard?.rect?.width > 0
        && pageErrors.length === 0),
    };
  } else if (requestedSurfaceTest === "quiz-worker-timing" || requestedSurfaceTest === "quiz-first-answer-touch") {
    const quizStartedAt = await page.evaluate(() => performance.now());
    const quizPhaseTimings = [{ name: "diagnostic_started", elapsedMs: 0 }];
    const recordQuizPhaseTiming = async (name) => {
      const elapsedMs = await page.evaluate((startedAt) => Math.round(performance.now() - startedAt), quizStartedAt);
      quizPhaseTimings.push({ name, elapsedMs });
      return elapsedMs;
    };
    await page.evaluate(() => {
      window.__foxiesDeckQuizUiEvents = [];
      for (const type of ["touchstart", "touchend", "pointerdown", "pointerup", "click", "animationend"]) {
        document.addEventListener(type, (event) => {
          const element = event.target instanceof Element ? event.target : null;
          const control = element?.closest("[data-quiz-presentation], [data-quiz-count-options] button");
          if (!control || window.__foxiesDeckQuizUiEvents.length >= 100) return;
          window.__foxiesDeckQuizUiEvents.push({
            type: event.type,
            target: control.getAttribute("data-quiz-presentation")
              ?? control.getAttribute("aria-label")
              ?? control.textContent?.trim().slice(0, 40)
              ?? control.tagName,
            trusted: event.isTrusted,
            elapsedMs: Math.round(performance.now()),
          });
        }, true);
      }
    });
    const touchTrace = [];
    let presentationSelectionVisible = false;
    let countSelectionVisible = false;
    let countOptionsReady = false;
    let firstQuestionVisible = false;
    let quizAnswerTouch = null;
    let questionVisibleAtMs = null;
    let quizGuardDiagnostics = null;
    let diagnosticFailure = null;
    let countSelectionDiagnostics = null;
    let presentationSelectionDiagnostics = null;
    let mainThreadCpuProfile = null;
    let cpuProfileError = null;
    let cpuProfileSession = null;
    let cpuProfileStarted = false;

    const summarizeCpuProfile = (profile) => {
      const nodes = new Map((profile.nodes ?? []).map((node) => [node.id, node]));
      const selfTimeByNode = new Map();
      let sampledMicroseconds = 0;
      for (let index = 0; index < (profile.samples?.length ?? 0); index += 1) {
        const nodeId = profile.samples[index];
        const delta = profile.timeDeltas?.[index] ?? 0;
        sampledMicroseconds += delta;
        selfTimeByNode.set(nodeId, (selfTimeByNode.get(nodeId) ?? 0) + delta);
      }
      const topSelfTime = [...selfTimeByNode.entries()]
        .map(([nodeId, selfMicroseconds]) => {
          const callFrame = nodes.get(nodeId)?.callFrame ?? {};
          return {
            functionName: callFrame.functionName || "(anonymous)",
            url: callFrame.url || null,
            lineNumber: Number.isSafeInteger(callFrame.lineNumber) ? callFrame.lineNumber + 1 : null,
            columnNumber: Number.isSafeInteger(callFrame.columnNumber) ? callFrame.columnNumber + 1 : null,
            selfMs: Math.round(selfMicroseconds / 100) / 10,
          };
        })
        .sort((left, right) => right.selfMs - left.selfMs)
        .slice(0, 30);
      return {
        durationMs: Math.round((profile.endTime - profile.startTime) / 100) / 10,
        sampledMs: Math.round(sampledMicroseconds / 100) / 10,
        sampleCount: profile.samples?.length ?? 0,
        topSelfTime,
      };
    };

    const stopCpuProfile = async () => {
      if (!cpuProfileSession) return;
      let profile = null;
      if (cpuProfileStarted) {
        try {
          ({ profile } = await cpuProfileSession.send("Profiler.stop"));
        } catch (error) {
          cpuProfileError ??= error instanceof Error ? error.message : String(error);
        }
        cpuProfileStarted = false;
      }
      await cpuProfileSession.send("Profiler.disable").catch(() => undefined);
      await cpuProfileSession.detach().catch(() => undefined);
      cpuProfileSession = null;
      if (profile) mainThreadCpuProfile = summarizeCpuProfile(profile);
    };

    const tapControl = async (locator, label) => {
      await locator.waitFor({ state: "visible", timeout: 20_000 });
      const hit = await locator.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        const x = rect.left + rect.width / 2;
        const y = rect.top + rect.height / 2;
        const target = document.elementFromPoint(x, y);
        return { centerHit: target === element || Boolean(target && element.contains(target)), x, y };
      });
      if (!hit.centerHit) throw new Error(`${label}_center_hit_test_failed`);
      const touch = await dispatchAndroidTouchTap(page, hit.x, hit.y);
      touchTrace.push({ label, hitTest: hit, touch });
    };

    try {
      const startLearning = page.locator('[data-tutorial-target="start-learning"]');
      await page.waitForFunction(() => {
        const button = document.querySelector('[data-tutorial-target="start-learning"]');
        return Boolean(button && !button.hasAttribute("disabled"));
      }, undefined, { timeout: 30_000 });
      await recordQuizPhaseTiming("start_learning_ready");
      try {
        if (requestedSurfaceTest !== "quiz-first-answer-touch"
          && process.env.FOXIESDECK_ANDROID_QUIZ_DISABLE_CPU_PROFILE !== "1") {
        cpuProfileSession = await page.context().newCDPSession(page);
        await cpuProfileSession.send("Profiler.enable");
        await cpuProfileSession.send("Profiler.start");
        cpuProfileStarted = true;
        }
      } catch (error) {
        cpuProfileError = error instanceof Error ? error.message : String(error);
        await cpuProfileSession?.detach().catch(() => undefined);
        cpuProfileSession = null;
      }
      await tapControl(startLearning, "start-learning");
      await recordQuizPhaseTiming("start_learning_tapped");

      presentationSelectionVisible = await page.locator("[data-quiz-presentation-selection]")
        .waitFor({ state: "visible", timeout: 30_000 }).then(() => true).catch(() => false);
      if (presentationSelectionVisible) await recordQuizPhaseTiming("presentation_selection_visible");
      if (!presentationSelectionVisible) {
        presentationSelectionDiagnostics = await page.evaluate(() => {
          const target = document.querySelector("[data-quiz-presentation-selection]");
          const describe = (element) => {
            const rect = element.getBoundingClientRect();
            const style = getComputedStyle(element);
            return {
              tag: element.tagName,
              id: element.id || null,
              className: typeof element.className === "string" ? element.className.slice(0, 180) : "",
              display: style.display,
              visibility: style.visibility,
              opacity: style.opacity,
              position: style.position,
              transform: style.transform,
              zIndex: style.zIndex,
              overflow: style.overflow,
              rect: {
                x: Math.round(rect.x),
                y: Math.round(rect.y),
                width: Math.round(rect.width),
                height: Math.round(rect.height),
              },
            };
          };
          const ancestors = [];
          for (let element = target, depth = 0; element && depth < 8; element = element.parentElement, depth += 1) {
            ancestors.push(describe(element));
          }
          return {
            found: Boolean(target),
            learnPhase: document.querySelector("[data-learn-phase]")?.getAttribute("data-learn-phase") ?? null,
            text: target?.textContent?.trim().slice(0, 240) ?? null,
            viewport: { width: innerWidth, height: innerHeight, devicePixelRatio },
            centerHit: target ? (() => {
              const rect = target.getBoundingClientRect();
              const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
              return hit === target || Boolean(hit && target.contains(hit));
            })() : false,
            ancestors,
            lastRoutingDiagnostic: window.__foxiesDeckQuizRoutingDiagnostics?.at(-1) ?? null,
          };
        });
        await fs.mkdir(path.dirname(quizStateScreenshotPath), { recursive: true });
        await page.screenshot({ path: quizStateScreenshotPath, fullPage: false }).catch(() => undefined);
        throw new Error("quiz_presentation_not_visible");
      }
      await tapControl(page.locator('[data-quiz-presentation="classic"]'), "classic-presentation");
      await recordQuizPhaseTiming("classic_presentation_tapped");

      countSelectionVisible = await page.locator("[data-quiz-count-selection]")
        .waitFor({ state: "visible", timeout: 20_000 }).then(() => true).catch(() => false);
      if (countSelectionVisible) await recordQuizPhaseTiming("count_selection_visible");
      if (!countSelectionVisible) {
        countSelectionDiagnostics = await page.evaluate((startedAt) => {
          const describe = (element) => {
            const rect = element.getBoundingClientRect();
            const style = getComputedStyle(element);
            return {
              tag: element.tagName,
              text: (element.textContent ?? "").trim().slice(0, 80),
              disabled: element instanceof HTMLButtonElement ? element.disabled : null,
              ariaBusy: element.getAttribute("aria-busy"),
              selected: element.getAttribute("data-selected"),
              className: typeof element.className === "string" ? element.className.slice(0, 160) : "",
              visible: element.getClientRects().length > 0 && style.visibility !== "hidden" && style.display !== "none",
              rect: { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) },
            };
          };
          return {
            elapsedMs: Math.round(performance.now() - startedAt),
            route: `${location.pathname}${location.search}`,
            documentVisibility: document.visibilityState,
            routeTransition: document.documentElement.dataset.routeTransition ?? null,
            presentationSections: Array.from(document.querySelectorAll("[data-quiz-presentation-selection]"), (section) => ({
              ...describe(section),
              busy: section.getAttribute("aria-busy"),
              options: Array.from(section.querySelectorAll("[data-quiz-presentation]"), describe),
            })),
            countSections: Array.from(document.querySelectorAll("[data-quiz-count-selection]"), describe),
            visibleQuizSelectors: [
              "[data-quiz-question-content]",
              "[data-quiz-language-selection]",
              "[data-quiz-presentation-selection]",
              "[data-quiz-count-selection]",
            ].flatMap((selector) => Array.from(document.querySelectorAll(selector))
              .filter((element) => element.getClientRects().length > 0)
              .map((element) => ({ selector, ...describe(element) }))),
            uiEvents: window.__foxiesDeckQuizUiEvents ?? [],
          };
        }, quizStartedAt);
        await fs.mkdir(path.dirname(quizStateScreenshotPath), { recursive: true });
        await page.screenshot({ path: quizStateScreenshotPath, fullPage: false }).catch(() => undefined);
        throw new Error("quiz_count_selection_not_visible_after_touch");
      }

      const firstCountOption = page.locator("[data-quiz-count-options] button").first();
      // The count intro is ~2.6 seconds by design and the profiled worker
      // completes within ~8 seconds. A 20-second ceiling is ample for this
      // isolated diagnosis and prevents repeating a 90-second blind wait.
      const countDeadline = Date.now() + 20_000;
      while (Date.now() < countDeadline) {
        if (await firstCountOption.isVisible().catch(() => false)
          && await firstCountOption.isEnabled().catch(() => false)) {
          countOptionsReady = true;
          break;
        }
        await page.waitForTimeout(250);
      }
      if (!countOptionsReady) {
        countSelectionDiagnostics = await page.evaluate((startedAt) => {
          const describe = (element) => {
            const rect = element.getBoundingClientRect();
            const style = getComputedStyle(element);
            return {
              tag: element.tagName,
              text: (element.textContent ?? "").trim().slice(0, 100),
              disabled: element instanceof HTMLButtonElement ? element.disabled : null,
              ariaBusy: element.getAttribute("aria-busy"),
              ariaLabel: element.getAttribute("aria-label"),
              className: typeof element.className === "string" ? element.className.slice(0, 180) : "",
              visible: element.getClientRects().length > 0 && style.visibility !== "hidden" && style.display !== "none",
              rect: { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) },
            };
          };
          return {
            elapsedMs: Math.round(performance.now() - startedAt),
            documentVisibility: document.visibilityState,
            routeTransition: document.documentElement.dataset.routeTransition ?? null,
            selections: Array.from(document.querySelectorAll("[data-quiz-count-selection]"), (section) => ({
              ...describe(section),
              ready: section.getAttribute("data-quiz-count-ready"),
              launching: section.getAttribute("data-quiz-count-launching"),
              buttons: Array.from(section.querySelectorAll("[data-quiz-count-options] button"), describe),
              intro: section.querySelector("[data-quiz-count-intro]")?.getAttribute("class") ?? null,
            })),
            uiEvents: window.__foxiesDeckQuizUiEvents ?? [],
          };
        }, quizStartedAt);
        await fs.mkdir(path.dirname(quizStateScreenshotPath), { recursive: true });
        await page.screenshot({ path: quizStateScreenshotPath, fullPage: false }).catch(() => undefined);
        throw new Error("quiz_count_options_not_ready_before_20s_diagnostic_deadline");
      }
      await recordQuizPhaseTiming("count_options_ready");
      if (process.env.FOXIESDECK_ANDROID_QUIZ_GUARD_ONLY === "1") {
        // Isolate the previously observed redirect window. Do not tap a count
        // option or wait for catalog/pool completion or a quiz question here.
        await page.waitForTimeout(1_500);
        quizGuardDiagnostics = await page.evaluate((startedAt) => {
          const guard = [...(window.__foxiesDeckQuizRoutingDiagnostics ?? [])]
            .reverse()
            .find((entry) => entry.layer === "learn-shell") ?? null;
          const countSection = document.querySelector("[data-quiz-count-selection]");
          return {
            elapsedMs: Math.round(performance.now() - startedAt),
            route: `${location.pathname}${location.search}`,
            countSelectionVisible: Boolean(countSection?.getClientRects().length),
            guard,
          };
        }, quizStartedAt);
        await stopCpuProfile();
        await page.screenshot({ path: screenshotPath, fullPage: false });
      } else {
        await tapControl(firstCountOption, "one-question-session");
        await recordQuizPhaseTiming("one_question_session_tapped");

        const question = page.locator("[data-quiz-question-content]:visible").first();
        firstQuestionVisible = await question.waitFor({ state: "visible", timeout: 90_000 })
          .then(() => true).catch(() => false);
        if (firstQuestionVisible) {
          questionVisibleAtMs = await page.evaluate((startedAt) => performance.now() - startedAt, quizStartedAt);
          quizPhaseTimings.push({ name: "first_question_visible", elapsedMs: Math.round(questionVisibleAtMs) });
          await stopCpuProfile();
          await page.screenshot({ path: screenshotPath, fullPage: false });
          if (requestedSurfaceTest === "quiz-first-answer-touch") {
            const questionType = await question.getAttribute("data-quiz-question-content");
            await page.evaluate(() => {
              window.__foxiesDeckQuizAnswerTouchEvents = [];
              for (const type of ["pointerdown", "pointerup", "click"]) {
                document.addEventListener(type, (event) => {
                  const target = event.target instanceof Element
                    ? event.target.closest("[data-quiz-question-content] button")
                    : null;
                  if (!target) return;
                  window.__foxiesDeckQuizAnswerTouchEvents.push({
                    type: event.type,
                    trusted: event.isTrusted,
                    label: (target.textContent ?? "").trim().slice(0, 100),
                  });
                }, true);
              }
            });
            if (questionType === "text") {
              const answerInput = question.locator('input[type="text"]');
              await answerInput.waitFor({ state: "visible", timeout: 8_000 });
              await tapControl(answerInput, "first-text-answer-input");
              const serial = touchTrace.at(-1)?.touch?.serial;
              if (!serial) throw new Error("quiz_text_input_touch_did_not_resolve_emulator");
              execFileSync("adb", ["-s", serial, "shell", "input", "text", "apple"], {
                windowsHide: true,
                stdio: "pipe",
              });
              await answerInput.waitFor({ state: "visible", timeout: 2_000 });
              await page.waitForFunction(() => {
                const input = document.querySelector('[data-quiz-question-content="text"] input[type="text"]');
                return input instanceof HTMLInputElement && input.value === "apple";
              }, undefined, { timeout: 3_000 });
              execFileSync("adb", ["-s", serial, "shell", "input", "keyevent", "4"], {
                windowsHide: true,
                stdio: "pipe",
              });
              const submitButton = question.locator("[data-quiz-question-actions] button").first();
              const submitLabel = (await submitButton.innerText()).trim().slice(0, 100);
              await tapControl(submitButton, "first-text-answer-submit");
              await page.waitForFunction(() => {
                const input = document.querySelector('[data-quiz-question-content="text"] input[type="text"]');
                return input instanceof HTMLInputElement && input.disabled;
              }, undefined, { timeout: 8_000 });
              quizAnswerTouch = await page.evaluate(() => ({
                feedback: "text-submitted",
                disabled: document.querySelector('[data-quiz-question-content="text"] input[type="text"]')?.disabled ?? false,
                touchEvents: window.__foxiesDeckQuizAnswerTouchEvents ?? [],
              }));
              quizAnswerTouch.questionType = questionType;
              quizAnswerTouch.answerLabel = "apple";
              quizAnswerTouch.submitLabel = submitLabel;
            } else {
              const answerOption = question.locator('button[data-quiz-answer-feedback="idle"]:visible').first();
              await answerOption.waitFor({ state: "visible", timeout: 8_000 });
              const optionIdentity = await answerOption.evaluate((element) => {
                const identityAttribute = [
                  "data-quiz-option",
                  "data-quiz-group-option",
                  "data-quiz-listening-option",
                  "data-quiz-definition-option",
                  "data-quiz-sentence-option",
                  "data-quiz-true-false-option",
                ].find((attribute) => element.hasAttribute(attribute));
                return {
                  questionType: element.closest("[data-quiz-question-content]")
                    ?.getAttribute("data-quiz-question-content") ?? null,
                  identityAttribute,
                  identity: identityAttribute ? element.getAttribute(identityAttribute) : null,
                  label: (element.textContent ?? "").trim().slice(0, 100),
                };
              });
              if (!optionIdentity.identityAttribute || !optionIdentity.identity) {
                throw new Error("quiz_first_answer_option_has_no_stable_identity");
              }
              await tapControl(answerOption, "first-choice-answer");
              await page.waitForFunction(() => Array.from(document.querySelectorAll(
                '[data-quiz-question-content] button[data-quiz-answer-feedback]',
              )).some((element) => ["correct", "incorrect"].includes(
                element.getAttribute("data-quiz-answer-feedback") ?? "",
              )), undefined, { timeout: 8_000 });
              quizAnswerTouch = await page.evaluate(({ identityAttribute, identity }) => {
                const question = Array.from(document.querySelectorAll("[data-quiz-question-content]"))
                  .find((element) => element.getClientRects().length > 0);
                const selected = question
                  ? Array.from(question.querySelectorAll("button[data-quiz-answer-feedback]"))
                    .find((element) => element.getAttribute(identityAttribute) === identity)
                  : null;
                return {
                  feedback: selected?.getAttribute("data-quiz-answer-feedback") ?? null,
                  disabled: selected instanceof HTMLButtonElement ? selected.disabled : null,
                  touchEvents: window.__foxiesDeckQuizAnswerTouchEvents ?? [],
                };
              }, optionIdentity);
              quizAnswerTouch.questionType = optionIdentity.questionType;
              quizAnswerTouch.answerLabel = optionIdentity.label;
            }
            const trustedAnswerClick = quizAnswerTouch.touchEvents.some((event) =>
              event.type === "click" && event.trusted
              && event.label === (quizAnswerTouch.submitLabel ?? quizAnswerTouch.answerLabel));
            if (questionType === "text"
              ? quizAnswerTouch.feedback !== "text-submitted" || !quizAnswerTouch.disabled || !trustedAnswerClick
              : !["correct", "incorrect"].includes(quizAnswerTouch.feedback ?? "") || !trustedAnswerClick) {
              throw new Error("quiz_first_answer_did_not_produce_trusted_feedback");
            }
            await page.screenshot({ path: screenshotPath, fullPage: false });
          }
        }
        if (requestedSurfaceTest !== "quiz-first-answer-touch") {
          await page.waitForFunction(() => (window.__foxiesDeckAndroidQuizWorkers ?? [])
            .some((worker) => worker.messages.some((message) => message.poolComplete || message.error)),
          undefined, { timeout: 45_000 }).catch(() => undefined);
        }
      }
    } catch (error) {
      diagnosticFailure = error instanceof Error ? error.message : String(error);
    }
    await stopCpuProfile();

    const quizTrace = await page.evaluate((startedAt) => {
      const workers = window.__foxiesDeckAndroidQuizWorkers ?? [];
      const resources = performance.getEntriesByType("resource")
        .map((entry) => {
          const url = new URL(entry.name, location.href);
          return {
            path: url.pathname,
            startMs: Math.round(entry.startTime - startedAt),
            durationMs: Math.round(entry.duration),
            responseStartMs: Math.round(entry.responseStart),
            responseEndMs: Math.round(entry.responseEnd),
            transferSize: entry.transferSize,
            encodedBodySize: entry.encodedBodySize,
            initiatorType: entry.initiatorType,
          };
        })
        .filter((entry) => entry.path.includes("/_vite-poc/assets/")
          && /quiz|worker|catalog|definition|translation|example|\/cards-[^/]+\.js(?:$|\?)/i.test(entry.path));
      const visibleQuestion = Array.from(document.querySelectorAll("[data-quiz-question-content]"))
        .find((element) => element.getClientRects().length > 0);
      return {
        route: `${location.pathname}${location.search}`,
        elapsedDocumentMs: Math.round(performance.now() - startedAt),
        workers: workers.map((worker) => ({
          script: worker.script,
          createdAtMs: Math.round(worker.createdAt - startedAt),
          messages: worker.messages,
          errors: worker.errors,
        })),
        resources,
        longTasks: (window.__foxiesDeckAndroidQuizLongTasks ?? [])
          .filter((entry) => entry.startTime >= startedAt)
          .map((entry) => ({ startOffsetMs: Math.round(entry.startTime - startedAt), durationMs: Math.round(entry.duration) })),
        visibleQuestionType: visibleQuestion?.getAttribute("data-quiz-question-content") ?? null,
        navigationDiagnostics: window.__foxiesDeckQuizRoutingDiagnostics ?? [],
        quizUiEvents: window.__foxiesDeckQuizUiEvents ?? [],
      };
    }, quizStartedAt);
    const profiledWorker = quizTrace.workers.find((worker) =>
      worker.messages.some((message) => message.catalogReady || message.poolStages),
    );
    const workerMessages = profiledWorker?.messages ?? [];
    const catalogReady = workerMessages.find((message) => message.catalogReady) ?? null;
    const poolComplete = workerMessages.find((message) => message.poolComplete) ?? null;
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      classification: requestedSurfaceTest === "quiz-first-answer-touch"
        ? "one-question answer-feedback slice only; no full quiz/reward acceptance or ANR attribution"
        : process.env.FOXIESDECK_ANDROID_QUIZ_GUARD_ONLY === "1"
        ? "quiz route-guard-only diagnostic; count option not selected and catalog/pool completion not awaited; does not explain a separate Android ANR"
        : "quiz-worker diagnostic only; does not count as full quiz acceptance or explain a separate Android ANR",
      interactionMethod: "ADB InputManager taps; DOM used only to locate controls and read hit tests/telemetry",
      quizPhaseTimings,
      presentationSelectionVisible,
      countSelectionVisible,
      countOptionsReady,
      countSelectionDiagnostics,
      presentationSelectionDiagnostics,
      mainThreadCpuProfile,
      cpuProfileError,
      firstQuestionVisible,
      questionVisibleAtMs,
      quizAnswerTouch,
      quizGuardDiagnostics,
      touchTrace,
      diagnosticFailure,
      profileInstrumentationPresent: Boolean(catalogReady && poolComplete?.poolStages),
      catalog: catalogReady ? {
        workerElapsedMs: catalogReady.elapsedMs,
        totalLoadMs: catalogReady.catalogLoadMs,
        cardCount: catalogReady.catalogCardCount,
        contentLength: catalogReady.catalogContentLength,
        manifestContentLength: catalogReady.catalogManifestContentLength,
        assets: catalogReady.catalogAssets,
      } : null,
      pool: poolComplete ? {
        workerElapsedMs: poolComplete.elapsedMs,
        reportedTotalMs: poolComplete.poolBuildMs,
        firstQuestionBuildMs: poolComplete.firstQuestionBuildMs,
        firstQuestionType: poolComplete.firstQuestionType,
        totalCandidates: poolComplete.totalCandidates,
        stages: poolComplete.poolStages,
      } : null,
      quizTrace,
      apiResponses,
      failedRequests,
        pageErrors,
      browserConsoleErrors,
      screenshotPath: firstQuestionVisible || process.env.FOXIESDECK_ANDROID_QUIZ_GUARD_ONLY === "1"
        ? path.relative(root, screenshotPath)
        : null,
      stateScreenshotPath: countSelectionDiagnostics || presentationSelectionDiagnostics
        ? path.relative(root, quizStateScreenshotPath)
        : null,
      pass: requestedSurfaceTest === "quiz-first-answer-touch"
        ? Boolean(presentationSelectionVisible && countSelectionVisible && countOptionsReady
          && firstQuestionVisible && quizAnswerTouch
          && (["correct", "incorrect"].includes(quizAnswerTouch.feedback)
            || (quizAnswerTouch.questionType === "text"
              && quizAnswerTouch.feedback === "text-submitted"
              && quizAnswerTouch.disabled === true))
          && quizAnswerTouch.touchEvents.some((event) => event.type === "click" && event.trusted
            && event.label === (quizAnswerTouch.submitLabel ?? quizAnswerTouch.answerLabel))
          && !pageErrors.length && !failedRequests.length && !browserConsoleErrors.length)
        : process.env.FOXIESDECK_ANDROID_QUIZ_GUARD_ONLY === "1"
        ? Boolean(presentationSelectionVisible && countSelectionVisible && countOptionsReady
          && quizGuardDiagnostics?.route.startsWith("/_vite-poc/learn")
          && quizGuardDiagnostics.countSelectionVisible
          && quizGuardDiagnostics.guard?.phase === "count"
          && quizGuardDiagnostics.guard?.activeCardCount > 0
          && quizGuardDiagnostics.guard?.hasAnyUsablePracticeCards === true
          && quizGuardDiagnostics.guard?.selectedModeIsUnavailable === false
          && quizGuardDiagnostics.guard?.redirectStarted === false
          && !pageErrors.length && !failedRequests.length)
        : Boolean(presentationSelectionVisible && countSelectionVisible && countOptionsReady
          && firstQuestionVisible && catalogReady && poolComplete?.poolStages && !pageErrors.length),
    };
  } else {
  const accountButton = page.locator('button[aria-haspopup="menu"]');
  const skipAccountMenuSetup = [
    "account-menu-touch",
    "quiz-worker-timing",
    "quiz-first-answer-touch",
    "missions-panel-touch",
    "pricing-details-touch",
    "theme-picker-touch",
    "profile-picture-picker-touch",
    "account-settings-touch",
    "landing-language-selection-touch",
    "mobile-main-nav-touch",
    "offline-note-close-protection-touch",
    "mission-claim-touch",
    "games-launch-touch",
    "word-challenge-answer-touch",
    "word-challenge-complete-level-touch",
    "memory-game-complete-level-touch",
    "word-match-incorrect-pair-touch",
    "word-match-complete-level-touch",
    "custom-card-create-touch",
    "learned-review-intro-touch",
    "ai-practice-chat-touch",
    "free-card-limit-touch",
    "daily-streak-calendar-touch",
    "leaderboard-consent-touch",
    "image-translate-gallery-submit-touch",
    "card-swipe-add-touch",
    "card-group-open-diagnostic",
  ].includes(requestedSurfaceTest ?? "");
  if (!skipAccountMenuSetup) {
    await accountButton.first().waitFor({ state: "visible", timeout: 5_000 });
    await accountButton.first().click();
    await page.getByText(email, { exact: true }).waitFor({ state: "visible", timeout: 10_000 });
    await page.screenshot({ path: screenshotPath, fullPage: false });
  }
  const landingVisible = await page.locator("[data-mobile-landing-dashboard]").isVisible();
  const authenticatedAccountMenuVisible = requestedSurfaceTest === "account-menu-touch"
    ? false
    : await page.getByText(email, { exact: true }).isVisible();
  originalViewport = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
  let setupAccountMenuClosedByTouch = false;
  if (requestedSurfaceTest && !skipAccountMenuSetup && requestedSurfaceTest !== "account-menu-touch"
    && await accountButton.first().getAttribute("aria-expanded") === "true") {
    const closeBox = await accountButton.first().boundingBox();
    if (closeBox) {
      await dispatchAndroidTouchTap(
        page,
        closeBox.x + closeBox.width / 2,
        closeBox.y + closeBox.height / 2,
      );
      setupAccountMenuClosedByTouch = await page.waitForFunction(() => {
        const trigger = document.querySelector('button[aria-haspopup="menu"]');
        return trigger?.getAttribute("aria-expanded") === "false";
      }, undefined, { timeout: 10_000 }).then(() => true).catch(() => false);
    }
  } else if (!requestedSurfaceTest) {
    await page.keyboard.press("Escape");
    await page.getByText(email, { exact: true }).waitFor({ state: "hidden", timeout: 5_000 }).catch(() => undefined);
  }

  if (requestedSurfaceTest === "free-card-limit-touch") {
    const trace = [];
    const armTouchTrace = async (locator, action) => locator.evaluate((element, actionName) => {
      if (!Array.isArray(window.__foxiesDeckFreeLimitTouchTrace)) window.__foxiesDeckFreeLimitTouchTrace = [];
      for (const type of ["pointerdown", "pointerup", "click"]) {
        element.addEventListener(type, (event) => window.__foxiesDeckFreeLimitTouchTrace.push({
          action: actionName,
          type,
          trusted: event.isTrusted,
        }), { capture: true, once: true });
      }
    }, action);
    const tap = async (locator, action) => {
      await locator.waitFor({ state: "visible", timeout: 15_000 });
      await waitForStableVisibleTouchTarget(locator);
      const box = await locator.boundingBox();
      if (!box) throw new Error(`${action} has no visible Android touch bounds.`);
      await armTouchTrace(locator, action);
      return dispatchAndroidTouchTap(page, box.x + box.width / 2, box.y + box.height / 2);
    };
    // Card Draw is the post-onboarding redirect route, not one of the five
    // mobile bottom-nav destinations. Enter it as a route precondition, then
    // use trusted ADB touches for the actual add/restriction interaction.
    await page.goto(`${appOrigin}/_vite-poc/card-draw`, { waitUntil: "commit", timeout: 25_000 });
    const routeReached = await page.waitForURL((url) => url.pathname === "/_vite-poc/card-draw", { timeout: 20_000 })
      .then(() => true)
      .catch(() => false);
    const workbench = page.locator("[data-card-draw-workbench]");
    const workbenchVisible = routeReached && await workbench.waitFor({ state: "visible", timeout: 20_000 })
      .then(() => true)
      .catch(() => false);
    const drawButton = page.locator('[data-tutorial-target="draw-cards-action"]');
    const activeCardsBefore = syntheticInventory.filter((card) => card.status === "active" && card.cardId.startsWith("de:")).length;
    let drawTouch = null;
    let drawnCardCount = 0;
    let drawnCardTerm = null;
    let flipTouch = null;
    let cardFlipped = false;
    let addTouch = null;
    let restrictionOpened = false;
    let restrictionTitle = null;
    let restrictionDescription = null;
    let restrictionCtaTouch = null;
    let restrictionCtaPlan = null;
    let detailsOpened = false;
    let detailsTitle = null;
    let detailsCloseTouch = null;
    let detailsClosed = false;
    let restrictionDismissTouch = null;
    let restrictionDismissed = false;
    let cardRemainedAvailable = false;
    let localActiveCardsAfter = null;
    if (workbenchVisible && activeCardsBefore === 50) {
      drawTouch = await tap(drawButton, "draw-cards");
      const firstDeal = page.locator('[data-card-deal-index="0"]');
      await firstDeal.waitFor({ state: "visible", timeout: 15_000 });
      drawnCardCount = await page.locator("[data-card-deal-index]").count().catch(() => 0);
      const card = firstDeal.locator("article").first();
      drawnCardTerm = await card.getAttribute("aria-label").catch(() => null);
      flipTouch = await tap(card, "flip-drawn-card");
      cardFlipped = await card.waitFor({ state: "visible", timeout: 5_000 })
        .then(async () => await card.getAttribute("data-card-face") === "front")
        .catch(() => false);
      const addButton = card.locator('[data-card-actions] button[data-tutorial-target="card-add"]');
      if (cardFlipped) addTouch = await tap(addButton, "attempt-add-at-free-limit");
      const restriction = page.locator('section[role="dialog"][aria-labelledby="upgrade-dialog-title"]');
      restrictionOpened = Boolean(addTouch) && await restriction.waitFor({ state: "visible", timeout: 10_000 })
        .then(() => true)
        .catch(() => false);
      if (restrictionOpened) {
        restrictionTitle = await restriction.locator("#upgrade-dialog-title").textContent().catch(() => null);
        restrictionDescription = await restriction.locator("p").first().textContent().catch(() => null);
        await page.screenshot({ path: screenshotPath.replace(/\.png$/iu, "-restriction-open.png"), fullPage: false });
        const restrictionCta = restriction.locator("button[data-restriction-subscription-details]");
        restrictionCtaPlan = await restrictionCta.getAttribute("data-restriction-subscription-details").catch(() => null);
        restrictionCtaTouch = await tap(restrictionCta, "restriction-subscription-details");
        const details = page.locator('[data-pricing-subscription-details][aria-hidden="false"]');
        detailsOpened = Boolean(restrictionCtaTouch) && await details.waitFor({ state: "visible", timeout: 20_000 })
          .then(() => true)
          .catch(() => false);
        if (detailsOpened) {
          detailsTitle = await details.locator("#pricing-subscription-details-title").textContent().catch(() => null);
          await page.screenshot({ path: screenshotPath.replace(/\.png$/iu, "-details-open.png"), fullPage: false });
          const closeButton = details.locator("button[aria-label]").first();
          detailsCloseTouch = await tap(closeButton, "subscription-details-close");
          detailsClosed = await details.waitFor({ state: "hidden", timeout: 15_000 }).then(() => true).catch(() => false);
        }
        if (await restriction.isVisible().catch(() => false)) {
          const maybeLater = restriction.locator("button[data-tutorial-restriction-later]");
          restrictionDismissTouch = await tap(maybeLater, "restriction-dismiss");
          restrictionDismissed = await restriction.waitFor({ state: "hidden", timeout: 10_000 }).then(() => true).catch(() => false);
        }
        cardRemainedAvailable = await card.getAttribute("data-card-face").then((face) => face === "front").catch(() => false)
          && await addButton.isVisible().catch(() => false);
      }
    }
    localActiveCardsAfter = await page.evaluate(() => {
      try {
        const persisted = JSON.parse(localStorage.getItem("foxiesdeck:v3") ?? "null");
        return Array.isArray(persisted?.state?.cards)
          ? persisted.state.cards.filter((card) => card.status === "active" && String(card.cardId).startsWith("de:")).length
          : null;
      } catch {
        return null;
      }
    });
    trace.push(...await page.evaluate(() => window.__foxiesDeckFreeLimitTouchTrace ?? []));
    await page.screenshot({ path: screenshotPath, fullPage: false });
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      classification: "free-plan active-card cap reached through Card Draw; restriction and subscription details only; no purchase",
      interactionMethod: "ADB InputManager taps for route, draw, card flip/add, restriction CTA and dismiss; synthetic inventory and mocked APIs",
      route: await page.evaluate(() => `${location.pathname}${location.search}`),
      landingVisible,
      routeEntry: "direct WebView navigation to the actual post-onboarding /card-draw route; interaction checks below use ADB touch",
      routeReached,
      workbenchVisible,
      activeCardsBefore,
      drawTouch,
      drawnCardCount,
      drawnCardTerm,
      flipTouch,
      cardFlipped,
      addTouch,
      restrictionOpened,
      restrictionTitle,
      restrictionDescription,
      restrictionCtaPlan,
      restrictionCtaTouch,
      detailsOpened,
      detailsTitle,
      detailsCloseTouch,
      detailsClosed,
      restrictionDismissTouch,
      restrictionDismissed,
      cardRemainedAvailable,
      localActiveCardsAfter,
      syntheticInventoryCountAfter: syntheticInventory.length,
      inventoryAddMutation,
      touchTrace: trace,
      pageErrors,
      apiPaths,
      apiResponses,
      failedRequests,
      focusedRequestInitiators,
      blockedUnmockedMutationPaths,
      screenshotPath: path.relative(root, screenshotPath),
      pass: landingVisible && routeReached && workbenchVisible && activeCardsBefore === 50
        && Boolean(drawTouch) && drawnCardCount > 0 && Boolean(drawnCardTerm) && Boolean(flipTouch) && cardFlipped
        && Boolean(addTouch) && restrictionOpened && Boolean(restrictionTitle) && restrictionCtaPlan === "basic_monthly"
        && Boolean(restrictionCtaTouch) && detailsOpened && Boolean(detailsTitle) && Boolean(detailsCloseTouch)
        && detailsClosed && Boolean(restrictionDismissTouch) && restrictionDismissed && cardRemainedAvailable
        && localActiveCardsAfter === 50 && syntheticInventory.length === 50 && inventoryAddMutation === null
        && ["draw-cards", "flip-drawn-card", "attempt-add-at-free-limit", "restriction-subscription-details", "subscription-details-close", "restriction-dismiss"]
          .every((action) => ["pointerdown", "pointerup", "click"].every((type) => trace.some((event) => (
            event.action === action && event.type === type && event.trusted === true
          ))))
        && blockedUnmockedMutationPaths.length === 0 && failedRequests.length === 0 && pageErrors.length === 0,
    };
  } else if (requestedSurfaceTest === "pricing-details-touch") {
    let slowConnectionPromptObserved = false;
    let slowConnectionPromptDismissedByTouch = false;
    let slowConnectionPromptTouchPoint = null;
    let slowConnectionPromptTouchTrace = [];
    const slowPrompt = page.locator('[data-slow-connection-prompt="true"]');
    if (await slowPrompt.isVisible().catch(() => false)) {
      slowConnectionPromptObserved = true;
      const continueButton = slowPrompt.getByRole("button", { name: "Keep using the app", exact: true });
      await continueButton.waitFor({ state: "visible", timeout: 5_000 });
      await continueButton.evaluate((element) => {
        window.__foxiesDeckPricingSlowPromptTouchTrace = [];
        for (const type of ["pointerdown", "pointerup", "click"]) {
          element.addEventListener(type, (event) => {
            window.__foxiesDeckPricingSlowPromptTouchTrace.push({ type, trusted: event.isTrusted });
          }, { capture: true });
        }
      });
      const promptBox = await continueButton.boundingBox();
      if (!promptBox) throw new Error("Pricing flow slow-connection prompt has no Android touch bounds.");
      slowConnectionPromptTouchPoint = await dispatchAndroidTouchTap(
        page,
        promptBox.x + promptBox.width / 2,
        promptBox.y + promptBox.height / 2,
      );
      slowConnectionPromptDismissedByTouch = await slowPrompt.waitFor({ state: "hidden", timeout: 5_000 })
        .then(() => true)
        .catch(() => false);
      slowConnectionPromptTouchTrace = await page.evaluate(() => window.__foxiesDeckPricingSlowPromptTouchTrace ?? []);
    }
    const pricingLink = page.locator('[data-mobile-main-nav] a[href$="/pricing"]');
    await pricingLink.waitFor({ state: "visible", timeout: 10_000 });
    const pricingLinkBox = await pricingLink.boundingBox();
    if (!pricingLinkBox) throw new Error("Pricing navigation item has no visible Android touch target.");
    const pricingNavigationTouch = await dispatchAndroidTouchTap(
      page,
      pricingLinkBox.x + pricingLinkBox.width / 2,
      pricingLinkBox.y + pricingLinkBox.height / 2,
    );
    const pricingRouteReached = await page.waitForURL((url) => url.pathname === "/_vite-poc/pricing", { timeout: 20_000 })
      .then(() => true)
      .catch(() => false);
    const pricingRouteRenderStartedAt = Date.now();
    const pricingRoot = page.locator("[data-pricing-page]");
    const pricingPageVisible = pricingRouteReached && await pricingRoot.waitFor({ state: "visible", timeout: 35_000 })
      .then(() => true)
      .catch(() => false);
    const pricingRouteRenderElapsedMs = Date.now() - pricingRouteRenderStartedAt;
    const pricingPages = page.locator("[data-pricing-mobile-view]");
    const pricingPageDiagnostics = await pricingPages.evaluateAll((elements) => elements.map((element) => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return {
        tagName: element.tagName,
        rect: rect.toJSON(),
        display: style.display,
        visibility: style.visibility,
        opacity: style.opacity,
        ariaHidden: element.getAttribute("aria-hidden"),
        hasClientRects: element.getClientRects().length > 0,
      };
    }));
    const pricingRootDiagnostics = await pricingRoot.evaluateAll((elements) => elements.map((element) => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return {
        rect: rect.toJSON(),
        display: style.display,
        visibility: style.visibility,
        opacity: style.opacity,
        hasClientRects: element.getClientRects().length > 0,
      };
    }));
    const visiblePricingPage = pricingPages.filter({ visible: true }).first();
    pricingInteractionDiagnostics = await visiblePricingPage
      .locator("a, button, [role='button']")
      .evaluateAll((elements) => elements.map((element) => {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
        return {
          tagName: element.tagName,
          text: element.textContent?.trim().slice(0, 160) ?? "",
          ariaLabel: element.getAttribute("aria-label"),
          role: element.getAttribute("role"),
          href: element.getAttribute("href"),
          type: element.getAttribute("type"),
          disabled: element instanceof HTMLButtonElement ? element.disabled : false,
          rect: rect.toJSON(),
          display: style.display,
          visibility: style.visibility,
          opacity: style.opacity,
          centerHitTagName: hit?.tagName ?? null,
          centerHitRole: hit?.getAttribute("role") ?? null,
          centerHitAriaLabel: hit?.getAttribute("aria-label") ?? null,
        };
      }));
    const checkoutCta = visiblePricingPage.locator("a, button").filter({ hasText: /subscribe|free|month/i }).last();
    await checkoutCta.waitFor({ state: "visible", timeout: 10_000 });
    const checkoutBox = await checkoutCta.boundingBox();
    if (!checkoutBox) throw new Error("Pricing checkout-details CTA has no visible Android touch target.");
    const ctaTouchTrace = await checkoutCta.evaluate((element) => {
      window.__foxiesDeckPricingCtaTouchTrace = [];
      for (const type of ["pointerdown", "pointerup", "click"]) {
        element.addEventListener(type, () => window.__foxiesDeckPricingCtaTouchTrace.push(type), { capture: true });
      }
      const rect = element.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return {
        rect: rect.toJSON(),
        accessibleLabel: element.getAttribute("aria-label"),
        text: element.innerText.trim(),
        hitIsCta: hit === element || Boolean(hit?.closest("button") === element),
      };
    });
    const checkoutDetailsTouch = await dispatchAndroidTouchTap(
      page,
      checkoutBox.x + checkoutBox.width / 2,
      checkoutBox.y + checkoutBox.height / 2,
    );
    const detailsOverlay = page.locator('[data-pricing-subscription-details][aria-hidden="false"]');
    const detailsOpened = await detailsOverlay.waitFor({ state: "visible", timeout: 20_000 })
      .then(() => true)
      .catch(() => false);
    const detailsTitle = detailsOpened
      ? await detailsOverlay.locator("#pricing-subscription-details-title").textContent().catch(() => null)
      : null;
    let closeTouchPoint = null;
    let closedByTouch = false;
    if (detailsOpened) {
      const closeButton = detailsOverlay.locator("button[aria-label]").first();
      const closeBox = await closeButton.boundingBox();
      if (closeBox) {
        closeTouchPoint = await dispatchAndroidTouchTap(
          page,
          closeBox.x + closeBox.width / 2,
          closeBox.y + closeBox.height / 2,
        );
        closedByTouch = await detailsOverlay.waitFor({ state: "hidden", timeout: 20_000 })
          .then(() => true)
          .catch(() => false);
      }
    }
    const checkoutCtaTouchTrace = await page.evaluate(() => window.__foxiesDeckPricingCtaTouchTrace ?? []);
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      classification: "pricing checkout CTA -> subscription details overlay open/close only; purchase and billing are not tested",
      interactionMethod: "adb shell input tap through Android InputManager; DOM used only to locate controls and observe state",
      landingVisible,
      pricingNavigationTouch,
      pricingRouteReached,
      pricingPageVisible,
      pricingRouteRenderElapsedMs,
      pricingPageDiagnostics,
      pricingInteractionDiagnostics,
      checkoutCtaTouch: ctaTouchTrace,
      checkoutDetailsTouch,
      detailsOpened,
      detailsTitle,
      checkoutCtaTouchTrace,
      slowConnectionPromptObserved,
      slowConnectionPromptDismissedByTouch,
      slowConnectionPromptTouchPoint,
      slowConnectionPromptTouchTrace,
      closeTouchPoint,
      closedByTouch,
      pricingRootDiagnostics,
      screenshotPath: path.relative(root, screenshotPath),
      pageErrors,
      apiPaths,
      apiResponses,
      failedRequests,
      pass: landingVisible && pricingRouteReached && pricingPageVisible && ctaTouchTrace.hitIsCta
        && checkoutCtaTouchTrace.includes("click") && detailsOpened && closedByTouch && pageErrors.length === 0
        && (!slowConnectionPromptObserved || (slowConnectionPromptDismissedByTouch
          && slowConnectionPromptTouchTrace.some((event) => event.type === "click" && event.trusted === true))),
    };
    await page.screenshot({ path: screenshotPath, fullPage: false });
  } else if (requestedSurfaceTest === "missions-panel-touch") {
    const landingReadinessSnapshot = await page.evaluate(() => ({
      documentReadyState: document.readyState,
      documentElapsedMs: Math.round(performance.now()),
      nativeLandingReadySignal: window.__foxiesDeckNativeLandingReady === true,
      authGatewayPresent: Boolean(document.querySelector("[data-mobile-auth-gateway]")),
      screenInteractiveMilestone: (window.__foxiesDeckVitePocMilestones ?? [])
        .find((item) => item?.name === "screen_interactive") ?? null,
      milestones: window.__foxiesDeckVitePocMilestones ?? [],
    }));
    const slowConnectionPrompt = page.locator('[data-slow-connection-prompt="true"]');
    const slowPromptShown = await slowConnectionPrompt.isVisible().catch(() => false);
    slowConnectionPromptDiagnostics = {
      shownAtReadiness: slowPromptShown,
      appearedDuringMissionsInteraction: false,
      dismissedByRealAndroidTouch: false,
      touchPoints: [],
    };
    const dismissSlowConnectionPrompt = async () => {
      if (!await slowConnectionPrompt.isVisible().catch(() => false)) return false;
      slowConnectionPromptDiagnostics.appearedDuringMissionsInteraction ||= !slowPromptShown;
      const continueButton = slowConnectionPrompt.locator("button").nth(1);
      await continueButton.waitFor({ state: "visible", timeout: 5_000 });
      const continueBox = await continueButton.boundingBox();
      if (!continueBox) throw new Error("Slow-connection continue action has no visible Android touch target.");
      const touchPoint = await dispatchAndroidTouchTap(
        page,
        continueBox.x + continueBox.width / 2,
        continueBox.y + continueBox.height / 2,
      );
      slowConnectionPromptDiagnostics.touchPoints.push(touchPoint);
      const dismissed = await slowConnectionPrompt.waitFor({ state: "hidden", timeout: 10_000 })
        .then(() => true)
        .catch(() => false);
      slowConnectionPromptDiagnostics.dismissedByRealAndroidTouch ||= dismissed;
      if (!dismissed) throw new Error("Slow-connection prompt remained visible after a real Android continue touch.");
      return true;
    };
    if (slowPromptShown) await dismissSlowConnectionPrompt();
    const trigger = page.locator("button:has([data-mobile-missions-icon])");
    await trigger.waitFor({ state: "visible", timeout: 10_000 });
    const triggerHitTest = await trigger.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      window.__foxiesDeckMissionsTouchTrace = [];
      if (!element.hasAttribute("data-missions-touch-traced")) {
        element.setAttribute("data-missions-touch-traced", "true");
        for (const type of ["pointerdown", "pointerup", "click"]) {
          element.addEventListener(type, () => window.__foxiesDeckMissionsTouchTrace.push({ type, elapsedMs: Math.round(performance.now()) }), { capture: true });
        }
      }
      return {
        rect: rect.toJSON(),
        hitTag: hit?.tagName ?? null,
        hitClass: String(hit?.className ?? ""),
        hitIsMissionsTrigger: hit === element || Boolean(hit?.closest("button") === element),
      };
    });

    const sheet = page.locator('[data-mobile-bottom-sheet][aria-hidden="false"][aria-label="Missions"]');
    const alreadyOpen = await sheet.isVisible().catch(() => false);
    const missionTouchPoints = [];
    const tapMissionsTrigger = async () => {
      const box = await trigger.boundingBox();
      if (!box) throw new Error("Missions trigger lost its visible Android touch target.");
      missionTouchPoints.push(await dispatchAndroidTouchTap(page, box.x + box.width / 2, box.y + box.height / 2));
      return page.waitForFunction(() => {
        if (document.querySelector('[data-mobile-bottom-sheet][aria-hidden="false"][aria-label="Missions"]')) return "missions";
        if (document.querySelector('[data-slow-connection-prompt="true"]')) return "slow-connection-prompt";
        return null;
      }, undefined, { timeout: 15_000, polling: 100 }).then((handle) => handle.jsonValue()).catch(() => null);
    };
    let interactionOutcome = alreadyOpen ? "missions" : await tapMissionsTrigger();
    if (interactionOutcome === "slow-connection-prompt") {
      await dismissSlowConnectionPrompt();
      interactionOutcome = await tapMissionsTrigger();
    }
    const opened = interactionOutcome === "missions"
      && await sheet.waitFor({ state: "visible", timeout: 15_000 }).then(() => true).catch(() => false);
    const missionTouchTrace = await page.evaluate(() => window.__foxiesDeckMissionsTouchTrace ?? []);
    const missionCard = page.locator('[data-mission-card="add_cards_1"]');
    const missionDataLoaded = opened
      && await missionCard.waitFor({ state: "visible", timeout: 10_000 }).then(() => true).catch(() => false);
    let missionDetailsOpened = false;
    let missionDetailsClosedByTouch = false;
    let missionCardTouchPoint = null;
    let missionDetailsCloseTouchPoint = null;
    if (missionDataLoaded) {
      const missionCardBox = await missionCard.boundingBox();
      if (missionCardBox) {
        missionCardTouchPoint = await dispatchAndroidTouchTap(
          page,
          missionCardBox.x + missionCardBox.width / 2,
          missionCardBox.y + missionCardBox.height / 2,
        );
        const detailsOverlay = page.locator("[data-mission-details-overlay]");
        missionDetailsOpened = await detailsOverlay.waitFor({ state: "visible", timeout: 15_000 })
          .then(() => true)
          .catch(() => false);
        if (missionDetailsOpened) {
          const closeDetails = detailsOverlay.locator('button[aria-label="Close"]');
          const closeDetailsBox = await closeDetails.boundingBox();
          if (closeDetailsBox) {
            missionDetailsCloseTouchPoint = await dispatchAndroidTouchTap(
              page,
              closeDetailsBox.x + closeDetailsBox.width / 2,
              closeDetailsBox.y + closeDetailsBox.height / 2,
            );
            missionDetailsClosedByTouch = await detailsOverlay.waitFor({ state: "hidden", timeout: 15_000 })
              .then(() => true)
              .catch(() => false);
          }
        }
      }
    }
    let closeTouchPoint = null;
    let closedByTouch = false;
    let screenshotCaptured = false;
    if (opened) {
      screenshotCaptured = await page.screenshot({ path: screenshotPath, fullPage: false, timeout: 5_000 })
        .then(() => true)
        .catch(() => false);
      const closeButton = sheet.locator("button[data-mobile-back-close]").first();
      const closeBox = await closeButton.boundingBox();
      if (closeBox) {
        closeTouchPoint = await dispatchAndroidTouchTap(
          page,
          closeBox.x + closeBox.width / 2,
          closeBox.y + closeBox.height / 2,
        );
        closedByTouch = await sheet.waitFor({ state: "hidden", timeout: 15_000 })
          .then(() => true)
          .catch(() => false);
      }
    }
    if (!opened) {
      screenshotCaptured = await page.screenshot({ path: screenshotPath, fullPage: false, timeout: 5_000 })
        .then(() => true)
        .catch(() => false);
    }
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      classification: "isolated Missions list/details touch test with synthetic mission data; reward claim and live server behavior remain untested",
      interactionMethod: "adb shell input tap through Android InputManager; DOM used only to locate controls and observe state",
      route: await page.evaluate(() => `${location.pathname}${location.search}`),
      landingVisible,
      landingReadyMs,
      landingReadyDocumentMs,
      landingWaitStrategy,
      landingNavigationTiming,
      landingReadinessSnapshot,
      slowConnectionPrompt: slowConnectionPromptDiagnostics,
      accountMenuUsedAsSetup: false,
      alreadyOpen,
      triggerHitTest,
      missionTouchPoints,
      missionTouchTrace,
      interactionOutcome,
      opened,
      missionDataLoaded,
      missionCardTouchPoint,
      missionDetailsOpened,
      missionDetailsClosedByTouch,
      missionDetailsCloseTouchPoint,
      closeTouchPoint,
      closedByTouch,
      screenshotCaptured,
      pageErrors,
      screenshotPath: path.relative(root, screenshotPath),
      apiPaths,
      apiResponses,
      failedRequests,
      pass: landingVisible && !alreadyOpen && opened && missionDataLoaded
        && missionDetailsOpened && missionDetailsClosedByTouch && closedByTouch
        && missionTouchTrace.some((event) => event.type === "click") && pageErrors.length === 0,
    };
  } else if (requestedSurfaceTest === "mission-claim-touch") {
    const trigger = page.locator("button:has([data-mobile-missions-icon])");
    await trigger.waitFor({ state: "visible", timeout: 10_000 });
    const triggerBox = await trigger.boundingBox();
    if (!triggerBox) throw new Error("Missions trigger has no visible Android touch target.");
    const openTouchPoint = await dispatchAndroidTouchTap(
      page,
      triggerBox.x + triggerBox.width / 2,
      triggerBox.y + triggerBox.height / 2,
    );
    const sheet = page.locator('[data-mobile-bottom-sheet][aria-hidden="false"][aria-label="Missions"]');
    const opened = await sheet.waitFor({ state: "visible", timeout: 15_000 })
      .then(() => true)
      .catch(() => false);
    const missionCard = page.locator('[data-mission-card="add_cards_1"]');
    const missionVisible = opened && await missionCard.waitFor({ state: "visible", timeout: 15_000 })
      .then(() => true)
      .catch(() => false);
    const initialMissionStatus = missionVisible ? await missionCard.getAttribute("data-mission-status") : null;
    let claimTouchPoint = null;
    let claimPointerTrace = [];
    let claimResponseStatus = null;
    let claimedStateVisible = false;
    let rewardFlightMounted = false;
    let chestRewardVisible = false;
    let rewardScreenshotCaptured = null;
    let displayedChestPoints = null;
    let displayedBlueGemReward = null;
    let rewardOverlayCompleted = false;
    let finalMissionStatus = null;
    let rewardOverlayTrace = [];
    let cachedMissionPoints = null;
    if (missionVisible && initialMissionStatus === "waiting") {
      await missionCard.evaluate((element) => {
        window.__foxiesDeckMissionClaimTouchTrace = [];
        window.__foxiesDeckMissionRewardOverlayTrace = [];
        let previous = null;
        const captureRewardOverlay = (event) => {
          const overlay = document.querySelector("[data-mission-reward-overlay]");
          const chest = document.querySelector("[data-chest-opening-view]");
          const state = {
            event,
            at: Math.round(performance.now()),
            overlayPresent: Boolean(overlay),
            overlayState: overlay?.getAttribute("data-state") ?? null,
            chestPresent: Boolean(chest),
            rewardSourcesPresent: Boolean(chest?.querySelector("[data-chest-reward-sources]")),
            rewardPointsText: chest?.querySelector("[data-chest-reward-points]")?.textContent?.trim() ?? null,
            rewardGems: Array.from(chest?.querySelectorAll("[data-chest-reward-gem]") ?? [], (element) => ({
              type: element.getAttribute("data-chest-reward-gem"),
              amount: element.getAttribute("aria-label"),
              displayedText: element.textContent?.trim() ?? null,
            })),
          };
          const signature = JSON.stringify(state);
          if (signature !== previous) window.__foxiesDeckMissionRewardOverlayTrace.push(state);
          previous = signature;
        };
        captureRewardOverlay("before-claim");
        const observer = new MutationObserver(() => captureRewardOverlay("mutation"));
        observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-state"] });
        window.__foxiesDeckMissionRewardOverlayObserver = observer;
        for (const type of ["pointerdown", "pointerup", "click"]) {
          element.addEventListener(type, () => window.__foxiesDeckMissionClaimTouchTrace.push(type), { capture: true });
        }
      });
      await missionCard.scrollIntoViewIfNeeded();
      const missionBox = await missionCard.boundingBox();
      if (!missionBox) throw new Error("Claimable mission has no visible Android touch target.");
      const claimResponse = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.origin === appOrigin && url.pathname === "/api/mobile/v1/missions"
          && response.request().method() === "POST";
      }, { timeout: 15_000 });
      claimTouchPoint = await dispatchAndroidTouchTap(
        page,
        missionBox.x + missionBox.width / 2,
        missionBox.y + missionBox.height / 2,
      );
      const response = await claimResponse;
      claimResponseStatus = response.status();
      claimedStateVisible = await page.waitForFunction(() => (
        document.querySelector('[data-mission-card="add_cards_1"]')?.getAttribute("data-mission-status") === "claimed"
      ), undefined, { timeout: 10_000 }).then(() => true).catch(() => false);
      rewardFlightMounted = await page.waitForFunction(() => (
        (window.__foxiesDeckMissionRewardOverlayTrace ?? []).some((event) => event.overlayPresent)
      ), undefined, { timeout: 15_000 }).then(() => true).catch(() => false);
      if (rewardFlightMounted) {
        chestRewardVisible = await page.waitForFunction(() => (
          (window.__foxiesDeckMissionRewardOverlayTrace ?? []).some((event) => event.rewardSourcesPresent)
        ), undefined, { timeout: 20_000 }).then(() => true).catch(() => false);
        if (chestRewardVisible) {
          // A screenshot round-trip may outlast the short reward reveal, and
          // querying the live DOM after it closes then reports null despite
          // the MutationObserver having captured the visible reward values.
          // Keep this behavioral assertion tied to the in-flight DOM trace;
          // the post-flow screenshot is not treated as reward-visual evidence.
          rewardScreenshotCaptured = null;
        }
        rewardOverlayCompleted = await page.waitForFunction(() => {
          const trace = window.__foxiesDeckMissionRewardOverlayTrace ?? [];
          const closingIndex = trace.findIndex((event) => event.overlayState === "closing");
          const detachedAfterClosing = closingIndex >= 0
            && trace.slice(closingIndex + 1).some((event) => !event.overlayPresent);
          return detachedAfterClosing && document.querySelector("[data-mission-reward-overlay]") === null;
        }, undefined, { timeout: 30_000 }).then(() => true).catch(() => false);
      }
      finalMissionStatus = await missionCard.getAttribute("data-mission-status").catch(() => null);
      cachedMissionPoints = await page.waitForFunction((cacheKey) => {
        try {
          const cached = JSON.parse(localStorage.getItem(cacheKey) ?? "null");
          return cached?.profile?.missionPoints === 25
            && cached?.profile?.chestPoints === 20
            && cached?.profile?.blueGems === 103
            ? {
                missionPoints: cached.profile.missionPoints,
                chestPoints: cached.profile.chestPoints,
                blueGems: cached.profile.blueGems,
              }
            : null;
        } catch {
          return null;
        }
      }, profileCacheKey, { timeout: 5_000 }).then((handle) => handle.jsonValue()).catch(() => null);
      claimPointerTrace = await page.evaluate(() => window.__foxiesDeckMissionClaimTouchTrace ?? []);
      rewardOverlayTrace = await page.evaluate(() => {
        window.__foxiesDeckMissionRewardOverlayObserver?.disconnect();
        return window.__foxiesDeckMissionRewardOverlayTrace ?? [];
      });
      const visibleRewardSnapshot = [...rewardOverlayTrace].reverse().find((event) => (
        event.rewardSourcesPresent && event.rewardPointsText !== null
      ));
      displayedChestPoints = visibleRewardSnapshot?.rewardPointsText ?? null;
      displayedBlueGemReward = visibleRewardSnapshot?.rewardGems
        ?.find((reward) => reward.type === "blue")?.displayedText ?? null;
    }
    await page.screenshot({ path: screenshotPath, fullPage: false });
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      classification: "claimable mission touch, synthetic points/gem reward reveal, full chest animation completion, and local profile update; no live mission/reward write",
      interactionMethod: "ADB InputManager tap; DOM used only to locate controls and observe state",
      route: await page.evaluate(() => `${location.pathname}${location.search}`),
      landingVisible,
      openTouchPoint,
      opened,
      missionId: "add_cards_1",
      initialMissionStatus,
      claimTouchPoint,
      claimPointerTrace,
      missionClaimRequest,
      claimResponseStatus,
      missionClaimResult,
      claimedStateVisible,
      rewardFlightMounted,
      chestRewardVisible,
      rewardScreenshotCaptured,
      rewardVisualScreenshotCaptured: false,
      displayedChestPoints,
      displayedBlueGemReward,
      rewardOverlayCompleted,
      finalMissionStatus,
      rewardOverlayTrace,
      rewardOverlayEverMounted: rewardOverlayTrace.some((event) => event.overlayPresent),
      cachedMissionPoints,
      pageErrors,
      apiPaths,
      apiResponses,
      failedRequests,
      screenshotPath: path.relative(root, screenshotPath),
      pass: landingVisible && opened && missionVisible && initialMissionStatus === "waiting"
        && claimPointerTrace.includes("pointerdown") && claimPointerTrace.includes("pointerup")
        && claimPointerTrace.includes("click") && missionClaimRequest?.missionId === "add_cards_1"
        && claimResponseStatus === 200 && missionClaimResult?.status === "success"
        && claimedStateVisible && rewardOverlayTrace.some((event) => event.overlayPresent)
        && chestRewardVisible && displayedChestPoints?.includes("20")
        && displayedBlueGemReward?.includes("3") && rewardOverlayCompleted
        && finalMissionStatus === "claimed"
        && cachedMissionPoints?.missionPoints === 25
        && cachedMissionPoints?.chestPoints === 20
        && cachedMissionPoints?.blueGems === 103
        && pageErrors.length === 0,
    };
  } else if (requestedSurfaceTest === "profile-picture-picker-touch") {
    const accountButton = page.locator('button[aria-haspopup="menu"]');
    const accountButtonBox = await accountButton.boundingBox();
    if (!accountButtonBox) throw new Error("Account menu trigger has no visible Android touch target.");
    const accountMenuTouchPoint = await dispatchAndroidTouchTap(
      page,
      accountButtonBox.x + accountButtonBox.width / 2,
      accountButtonBox.y + accountButtonBox.height / 2,
    );
    const accountMenu = page.locator('[role="menu"][aria-hidden="false"]');
    const accountMenuOpened = await accountMenu.waitFor({ state: "visible", timeout: 10_000 })
      .then(() => true)
      .catch(() => false);
    const pictureTrigger = page.locator('[data-account-menu-identity] button[aria-label]');
    await pictureTrigger.waitFor({ state: "visible", timeout: 10_000 });
    const pictureTriggerBox = await pictureTrigger.boundingBox();
    if (!pictureTriggerBox) throw new Error("Profile-picture trigger has no visible Android touch target.");
    const picturePickerTouchPoint = await dispatchAndroidTouchTap(
      page,
      pictureTriggerBox.x + pictureTriggerBox.width / 2,
      pictureTriggerBox.y + pictureTriggerBox.height / 2,
    );
    const picker = page.locator('[data-mobile-bottom-sheet][aria-hidden="false"][aria-label="Choose profile picture"]');
    const pickerOpened = await picker.waitFor({ state: "visible", timeout: 15_000 })
      .then(() => true)
      .catch(() => false);
    const screenshotCaptured = pickerOpened && await page.screenshot({ path: screenshotPath, fullPage: false, timeout: 5_000 })
      .then(() => true)
      .catch(() => false);
    const option = picker.locator('button[aria-pressed="false"]').first();
    if (pickerOpened) await option.waitFor({ state: "visible", timeout: 10_000 });
    const selectedOptionLabel = pickerOpened ? await option.getAttribute("aria-label") : null;
    const optionBox = pickerOpened ? await option.boundingBox() : null;
    if (pickerOpened && !optionBox) throw new Error("Unselected profile picture has no visible Android touch target.");
    const optionHitTest = pickerOpened ? await option.evaluate((element) => {
      window.__foxiesDeckProfilePictureTouchTrace = [];
      for (const type of ["pointerdown", "pointerup", "click"]) {
        element.addEventListener(type, () => window.__foxiesDeckProfilePictureTouchTrace.push(type), { capture: true });
      }
      const rect = element.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return {
        rect: rect.toJSON(),
        hitTag: hit?.tagName ?? null,
        hitIsOption: hit === element || Boolean(hit?.closest("button") === element),
      };
    }) : null;
    const profilePictureResponsePromise = pickerOpened
      ? page.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.pathname === "/api/mobile/v1/auth-actions" && response.request().method() === "POST";
      }, { timeout: 15_000 }).catch(() => null)
      : Promise.resolve(null);
    const profilePictureSelectionTouchPoint = optionBox
      ? await dispatchAndroidTouchTap(page, optionBox.x + optionBox.width / 2, optionBox.y + optionBox.height / 2)
      : null;
    const profilePictureResponse = await profilePictureResponsePromise;
    const profilePictureResponseStatus = profilePictureResponse?.status() ?? null;
    const profilePictureResponseBody = await profilePictureResponse?.json().catch(() => null) ?? null;
    const profilePicturePickerClosed = pickerOpened
      && await picker.waitFor({ state: "hidden", timeout: 15_000 }).then(() => true).catch(() => false);
    const profilePictureAvatarSource = await page.waitForFunction(() => {
      const source = document.querySelector('button[aria-haspopup="menu"] img')?.getAttribute("src") ?? "";
      return source.endsWith("/profile-pictures/pp_2.webp") ? source : null;
    }, undefined, { timeout: 10_000 }).then((handle) => handle.jsonValue()).catch(() => null);
    const profilePictureTouchTrace = await page.evaluate(() => window.__foxiesDeckProfilePictureTouchTrace ?? []);
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      classification: "isolated profile-picture selection using mocked auth-action API; no live profile write",
      interactionMethod: "adb shell input tap through Android InputManager; DOM used only to locate controls and observe state",
      route: await page.evaluate(() => `${location.pathname}${location.search}`),
      landingVisible,
      accountMenuOpened,
      accountMenuTouchPoint,
      picturePickerTouchPoint,
      pickerOpened,
      selectedOptionLabel,
      optionHitTest,
      profilePictureSelectionTouchPoint,
      profilePictureTouchTrace,
      profilePictureUpdateRequest,
      profilePictureResponseStatus,
      profilePictureResponseBody,
      profilePicturePickerClosed,
      profilePictureAvatarSource,
      screenshotCaptured,
      screenshotPath: path.relative(root, screenshotPath),
      pageErrors,
      apiPaths,
      apiResponses,
      failedRequests,
      pass: landingVisible && accountMenuOpened && pickerOpened && optionHitTest?.hitIsOption
        && profilePictureTouchTrace.includes("pointerdown")
        && profilePictureTouchTrace.includes("pointerup")
        && profilePictureTouchTrace.includes("click")
        && profilePictureUpdateRequest?.operation === "update_profile_picture"
        && profilePictureUpdateRequest.profilePictureIndex === 1
        && profilePictureResponseStatus === 200 && profilePictureResponseBody?.status === "success"
        && profilePicturePickerClosed && Boolean(profilePictureAvatarSource) && pageErrors.length === 0,
    };
  } else if (requestedSurfaceTest === "account-settings-touch") {
    const accountButton = page.locator('button[aria-haspopup="menu"]');
    const accountButtonBox = await accountButton.boundingBox();
    if (!accountButtonBox) throw new Error("Account menu trigger has no visible Android touch target.");
    const accountMenuTouchPoint = await dispatchAndroidTouchTap(
      page,
      accountButtonBox.x + accountButtonBox.width / 2,
      accountButtonBox.y + accountButtonBox.height / 2,
    );
    const accountMenu = page.locator('[role="menu"][aria-hidden="false"]');
    const accountMenuOpened = await accountMenu.waitFor({ state: "visible", timeout: 10_000 })
      .then(() => true)
      .catch(() => false);
    const settingsLink = accountMenu.locator('a[href$="/account/settings"]');
    await settingsLink.waitFor({ state: "visible", timeout: 10_000 });
    const settingsLinkBox = await settingsLink.boundingBox();
    if (!settingsLinkBox) throw new Error("Account settings link has no visible Android touch target.");
    const settingsLinkHitTest = await settingsLink.evaluate((element) => {
      window.__foxiesDeckAccountSettingsTouchTrace = [];
      for (const type of ["pointerdown", "pointerup", "click"]) {
        element.addEventListener(type, () => window.__foxiesDeckAccountSettingsTouchTrace.push(type), { capture: true });
      }
      const rect = element.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return {
        href: element.getAttribute("href"),
        rect: rect.toJSON(),
        hitTag: hit?.tagName ?? null,
        hitIsSettingsLink: hit === element || Boolean(hit?.closest('a[href$="/account/settings"]') === element),
      };
    });
    const settingsNavigationTouchPoint = await dispatchAndroidTouchTap(
      page,
      settingsLinkBox.x + settingsLinkBox.width / 2,
      settingsLinkBox.y + settingsLinkBox.height / 2,
    );
    const settingsRouteReached = await page.waitForURL((url) => url.pathname === "/_vite-poc/account/settings", { timeout: 20_000 })
      .then(() => true)
      .catch(() => false);
    const displayNameInput = page.locator('form input[name="displayName"]');
    const settingsFormVisible = settingsRouteReached
      && await displayNameInput.waitFor({ state: "visible", timeout: 15_000 }).then(() => true).catch(() => false);
    const displayNameValue = settingsFormVisible ? await displayNameInput.inputValue() : null;
    const emailFieldReadOnly = settingsFormVisible
      && await page.locator('form input[readonly][disabled]').count() === 1;
    let displayNameTouchPoint = null;
    let displayNamePointerTrace = [];
    let displayNameInputHitTest = null;
    let displayNameFocusDiagnostics = null;
    let displayNameFocused = false;
    let androidKeyboardShown = false;
    const updatedDisplayName = "foxyaqaprofileupdate";
    let displayNameSelectionVerified = false;
    let displayNameEntryVerified = false;
    let observedDisplayName = null;
    let keyboardBackKeptSettings = false;
    let saveFormScrollTouch = null;
    let saveTouchPoint = null;
    let saveButtonHitTest = null;
    let saveButtonLayoutBeforeTap = null;
    let saveButtonUncoverScrollTouch = null;
    let saveButtonLayoutAfterUncoverScroll = null;
    let savePointerTrace = [];
    let saveRequestTimedOut = false;
    let saveResponseStatus = null;
    let saveFormStateAfterTouch = null;
    let savedStatusVisible = false;
    if (settingsFormVisible) {
      await displayNameInput.scrollIntoViewIfNeeded();
      const displayNameBox = await displayNameInput.boundingBox();
      if (!displayNameBox) throw new Error("Account display-name field has no visible Android touch bounds.");
      displayNameInputHitTest = await displayNameInput.evaluate((element) => {
        window.__foxiesDeckAccountSettingsInputTrace = [];
        window.__foxiesDeckAccountSettingsFocusTrace = [];
        for (const type of ["pointerdown", "pointerup", "click"]) {
          element.addEventListener(type, () => window.__foxiesDeckAccountSettingsInputTrace.push(type), { capture: true });
        }
        for (const type of ["focus", "blur", "focusin", "focusout"]) {
          document.addEventListener(type, (event) => {
            if (event.target !== element) return;
            window.__foxiesDeckAccountSettingsFocusTrace.push({
              type,
              trusted: event.isTrusted,
              defaultPrevented: event.defaultPrevented,
            });
          }, { capture: true });
        }
        const rect = element.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
        const style = getComputedStyle(element);
        return {
          type: element.type,
          disabled: element.disabled,
          readOnly: element.readOnly,
          rect: rect.toJSON(),
          pointerEvents: style.pointerEvents,
          visibility: style.visibility,
          opacity: style.opacity,
          centerHitTag: hit?.tagName ?? null,
          centerHitId: hit instanceof HTMLElement ? hit.id : null,
          centerHitsInput: hit === element,
          focusedBeforeTouch: document.activeElement === element,
        };
      });
      displayNameTouchPoint = await dispatchAndroidTouchTap(
        page,
        displayNameBox.x + displayNameBox.width / 2,
        displayNameBox.y + displayNameBox.height / 2,
      );
      displayNameFocused = await page.waitForFunction(() => document.activeElement?.matches('form input[name="displayName"]'),
        undefined, { timeout: 5_000 }).then(() => true).catch(() => false);
      displayNameFocusDiagnostics = await displayNameInput.evaluate((element) => ({
        focusedAfterTouch: document.activeElement === element,
        activeElementTag: document.activeElement?.tagName ?? null,
        activeElementName: document.activeElement instanceof HTMLInputElement ? document.activeElement.name : null,
        focusTrace: window.__foxiesDeckAccountSettingsFocusTrace ?? [],
      })).catch(() => null);
      if (displayNameFocused) {
        const serial = process.env.FOXIESDECK_ANDROID_DEVICE_SERIAL ?? "emulator-5554";
        const imeDeadline = Date.now() + 8_000;
        while (Date.now() < imeDeadline) {
          const inputMethodDump = execFileSync("adb", ["-s", serial, "shell", "dumpsys", "input_method"], {
            encoding: "utf8",
            windowsHide: true,
            stdio: ["ignore", "pipe", "ignore"],
          });
          if (/\bmInputShown=true\b/u.test(inputMethodDump)) {
            androidKeyboardShown = true;
            break;
          }
          await page.waitForTimeout(250);
        }
        if (androidKeyboardShown) {
          // Replace the synthetic name with Android key events rather than
          // assigning a value through the browser automation API. Use the
          // platform key-combination command to select all, then pace each
          // typed character against the resulting DOM value.
          execFileSync("adb", ["-s", serial, "shell", "input", "keycombination", "113", "29"], {
            windowsHide: true,
            stdio: "pipe",
          });
          displayNameSelectionVerified = await page.waitForFunction(() => {
            const input = document.querySelector('form input[name="displayName"]');
            return input instanceof HTMLInputElement && input.value.length > 0
              && input.selectionStart === 0 && input.selectionEnd === input.value.length;
          }, undefined, { timeout: 2_000 }).then(() => true).catch(() => false);
          let typedPrefix = "";
          if (displayNameSelectionVerified) {
            for (const character of updatedDisplayName) {
              execFileSync("adb", ["-s", serial, "shell", "input", "text", character], {
                windowsHide: true,
                stdio: "pipe",
              });
              typedPrefix += character;
              const prefixAccepted = await page.waitForFunction((expected) => (
                document.querySelector('form input[name="displayName"]')?.value === expected
              ), typedPrefix, { timeout: 2_000 }).then(() => true).catch(() => false);
              if (!prefixAccepted) break;
            }
          }
          displayNameEntryVerified = displayNameSelectionVerified && typedPrefix === updatedDisplayName
            && await page.waitForFunction((expected) => (
              document.querySelector('form input[name="displayName"]')?.value === expected
            ), updatedDisplayName, { timeout: 2_000 }).then(() => true).catch(() => false);
          observedDisplayName = await displayNameInput.inputValue().catch(() => null);
        }
      }
      displayNamePointerTrace = await page.evaluate(() => window.__foxiesDeckAccountSettingsInputTrace ?? []);
      if (displayNameEntryVerified) {
        const serial = process.env.FOXIESDECK_ANDROID_DEVICE_SERIAL ?? "emulator-5554";
        execFileSync("adb", ["-s", serial, "shell", "input", "keyevent", "4"], { windowsHide: true, stdio: "pipe" });
        await page.waitForTimeout(400);
        keyboardBackKeptSettings = await page.evaluate(() => location.pathname === "/_vite-poc/account/settings")
          && await displayNameInput.isVisible().catch(() => false)
          && await displayNameInput.inputValue().catch(() => "") === updatedDisplayName;
        const saveButton = page.getByRole("button", { name: "Save settings", exact: true });
        await saveButton.waitFor({ state: "visible", timeout: 10_000 });
        const viewport = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
        saveFormScrollTouch = await dispatchAndroidTouchSwipe(
          page,
          viewport.width * 0.62,
          viewport.height * 0.84,
          viewport.width * 0.62,
          viewport.height * 0.56,
          400,
        );
        await page.waitForTimeout(250);
        const saveBox = await saveButton.boundingBox();
        if (!saveBox) throw new Error("Account settings save button has no visible Android touch bounds.");
        const readSaveButtonLayout = () => page.evaluate(() => {
          const button = document.querySelector('form button[type="submit"]');
          const nav = document.querySelector("[data-mobile-main-nav-frame]");
          const scrollElement = document.scrollingElement;
          if (!(button instanceof HTMLElement)) return null;
          const buttonRect = button.getBoundingClientRect();
          const navRect = nav?.getBoundingClientRect() ?? null;
          const viewportBottom = window.visualViewport?.height ?? window.innerHeight;
          const unobscuredBottom = Math.min(viewportBottom, navRect?.top ?? viewportBottom);
          return {
            viewport: { width: window.innerWidth, height: window.innerHeight, visualHeight: viewportBottom },
            buttonRect: buttonRect.toJSON(),
            navRect: navRect?.toJSON() ?? null,
            unobscuredBottom,
            bottomOcclusionPx: Math.max(0, buttonRect.bottom - unobscuredBottom),
            unobscuredByBottomNav: buttonRect.top >= 0 && buttonRect.bottom <= unobscuredBottom,
            documentScroll: scrollElement ? {
              top: scrollElement.scrollTop,
              height: scrollElement.scrollHeight,
              clientHeight: scrollElement.clientHeight,
              maxTop: Math.max(0, scrollElement.scrollHeight - scrollElement.clientHeight),
            } : null,
          };
        });
        saveButtonLayoutBeforeTap = await readSaveButtonLayout();
        saveButtonHitTest = await saveButton.evaluate((element) => {
          window.__foxiesDeckAccountSettingsSaveTrace = [];
          for (const type of ["pointerdown", "pointerup", "click"]) {
            element.addEventListener(type, () => window.__foxiesDeckAccountSettingsSaveTrace.push(type), { capture: true });
          }
          const rect = element.getBoundingClientRect();
          const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
          const form = element.closest("form");
          return {
            rect: rect.toJSON(),
            disabled: element.disabled,
            hitTag: hit?.tagName ?? null,
            hitIsSaveButton: hit === element || Boolean(hit?.closest("button") === element),
            formValid: form instanceof HTMLFormElement ? form.checkValidity() : null,
          };
        });
        const profileUpdateResponse = page.waitForResponse((response) => {
          const url = new URL(response.url());
          return url.origin === appOrigin && url.pathname === "/api/mobile/v1/auth-actions"
            && response.request().method() === "POST";
        }, { timeout: 6_000 }).then((response) => ({ response }), () => ({ response: null }));
        saveTouchPoint = await dispatchAndroidTouchTap(
          page,
          saveBox.x + saveBox.width / 2,
          saveBox.y + saveBox.height / 2,
        );
        const profileUpdateOutcome = await profileUpdateResponse;
        saveRequestTimedOut = profileUpdateOutcome.response === null;
        saveResponseStatus = profileUpdateOutcome.response?.status() ?? null;
        savePointerTrace = await page.evaluate(() => window.__foxiesDeckAccountSettingsSaveTrace ?? []).catch(() => []);
        saveFormStateAfterTouch = await page.evaluate(() => {
          const form = document.querySelector('form input[name="displayName"]')?.closest("form");
          return {
            route: `${location.pathname}${location.search}`,
            displayName: document.querySelector('form input[name="displayName"]')?.value ?? null,
            formValid: form instanceof HTMLFormElement ? form.checkValidity() : null,
            submitButtons: Array.from(form?.querySelectorAll('button[type="submit"]') ?? []).map((button) => ({
              text: button.textContent?.trim() ?? "",
              disabled: button.disabled,
              ariaBusy: button.getAttribute("aria-busy"),
            })),
            visibleAlerts: Array.from(document.querySelectorAll('[role="alert"]'))
              .filter((element) => element.getClientRects().length > 0)
              .map((element) => element.textContent?.trim() ?? ""),
            pageTextTail: document.body.innerText.replace(/\s+/g, " ").trim().slice(-500),
          };
        }).catch(() => null);
        if (profileUpdateOutcome.response) {
          savedStatusVisible = await page.getByText("Profile settings saved.", { exact: true })
            .waitFor({ state: "visible", timeout: 10_000 }).then(() => true).catch(() => false);
          const viewport = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
          saveButtonUncoverScrollTouch = await dispatchAndroidTouchSwipe(
            page,
            viewport.width * 0.62,
            viewport.height * 0.72,
            viewport.width * 0.62,
            viewport.height * 0.4,
            400,
          );
          await page.waitForTimeout(250);
          saveButtonLayoutAfterUncoverScroll = await readSaveButtonLayout();
        }
      }
    }
    const screenshotCaptured = settingsFormVisible && await page.screenshot({ path: screenshotPath, fullPage: false, timeout: 5_000 })
      .then(() => true)
      .catch(() => false);
    const navigationTouchTrace = await page.evaluate(() => window.__foxiesDeckAccountSettingsTouchTrace ?? []);
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      classification: "isolated account-menu/settings touch navigation and synthetic profile update through the versioned auth endpoint; no live profile write or visual parity",
      interactionMethod: "ADB InputManager taps/key events/text input and Android Back; DOM used only to locate controls and observe state",
      route: await page.evaluate(() => `${location.pathname}${location.search}`),
      landingVisible,
      accountMenuOpened,
      accountMenuTouchPoint,
      settingsLinkHitTest,
      settingsNavigationTouchPoint,
      navigationTouchTrace,
      settingsRouteReached,
      settingsFormVisible,
      displayNameValue,
      emailFieldReadOnly,
      displayNameTouchPoint,
      displayNamePointerTrace,
      displayNameInputHitTest,
      displayNameFocusDiagnostics,
      displayNameFocused,
      androidKeyboardShown,
      updatedDisplayName,
      displayNameSelectionVerified,
      displayNameEntryVerified,
      observedDisplayName,
      keyboardBackKeptSettings,
      saveFormScrollTouch,
      saveTouchPoint,
      saveButtonHitTest,
      saveButtonLayoutBeforeTap,
      saveButtonUncoverScrollTouch,
      saveButtonLayoutAfterUncoverScroll,
      savePointerTrace,
      saveRequestTimedOut,
      saveFormStateAfterTouch,
      profileUpdateRequest,
      profileUpdateResponseStatus: saveResponseStatus,
      profileUpdateResult,
      savedStatusVisible,
      screenshotCaptured,
      screenshotPath: path.relative(root, screenshotPath),
      pageErrors,
      apiPaths,
      apiResponses,
      failedRequests,
      pass: landingVisible && accountMenuOpened && settingsLinkHitTest.hitIsSettingsLink
        && navigationTouchTrace.includes("pointerdown") && navigationTouchTrace.includes("pointerup")
        && navigationTouchTrace.includes("click") && settingsRouteReached && settingsFormVisible
        && displayNameValue === "Foxy Android Test" && emailFieldReadOnly
        && displayNamePointerTrace.includes("pointerdown") && displayNamePointerTrace.includes("pointerup")
        && displayNamePointerTrace.includes("click") && displayNameFocused && androidKeyboardShown && displayNameEntryVerified
        && keyboardBackKeptSettings && saveTouchPoint !== null
        && savePointerTrace.includes("pointerdown") && savePointerTrace.includes("pointerup")
        && savePointerTrace.includes("click") && profileUpdateRequest?.operation === "update_profile"
        && profileUpdateRequest.displayName === updatedDisplayName && saveResponseStatus === 200
        && profileUpdateResult?.status === "success" && savedStatusVisible
        && saveButtonLayoutAfterUncoverScroll?.unobscuredByBottomNav === true && pageErrors.length === 0,
    };
  } else if (requestedSurfaceTest === "theme-picker-touch") {
    const trigger = page.locator('button[aria-label="Themes"]');
    await trigger.waitFor({ state: "visible", timeout: 10_000 });
    const triggerBox = await trigger.boundingBox();
    if (!triggerBox) throw new Error("Theme-picker trigger has no visible Android touch target.");
    const triggerHitTest = await trigger.evaluate((element) => {
      window.__foxiesDeckThemeTouchTrace = [];
      for (const type of ["pointerdown", "pointerup", "click"]) {
        element.addEventListener(type, () => window.__foxiesDeckThemeTouchTrace.push(type), { capture: true, once: true });
      }
      const rect = element.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return {
        rect: rect.toJSON(),
        hitTag: hit?.tagName ?? null,
        hitHasThemeTrigger: Boolean(hit?.closest('button[aria-label="Themes"]')),
      };
    });
    const openTouchPoint = await dispatchAndroidTouchTap(
      page,
      triggerBox.x + triggerBox.width / 2,
      triggerBox.y + triggerBox.height / 2,
    );
    await page.waitForTimeout(500);
    const interactionDiagnostics = await page.evaluate(() => ({
      triggerEvents: window.__foxiesDeckThemeTouchTrace ?? [],
      sheets: Array.from(document.querySelectorAll("[data-mobile-bottom-sheet]")).map((element) => ({
        label: element.getAttribute("aria-label"),
        ariaHidden: element.getAttribute("aria-hidden"),
        rect: element.getBoundingClientRect().toJSON(),
      })),
    }));
    const sheet = page.locator('[data-mobile-bottom-sheet][aria-hidden="false"][aria-label="Themes"]');
    const opened = await sheet.waitFor({ state: "visible", timeout: 10_000 })
      .then(() => true)
      .catch(() => false);
    let paidThemeTouchPoint = null;
    let paidThemeHitTest = null;
    let paidThemePointerTrace = [];
    let restrictionOpened = false;
    let restrictionCloseTouchPoint = null;
    let restrictionClosedByTouch = false;
    let selectedThemeIdAfterRestriction = null;
    let themeRequestCountAfterRestriction = null;
    if (opened) {
      const paidTheme = sheet.locator('button[aria-label="Ocean Blue Dark"]');
      await paidTheme.waitFor({ state: "visible", timeout: 10_000 });
      const paidThemeBox = await paidTheme.boundingBox();
      if (!paidThemeBox) throw new Error("Paid theme option has no visible Android touch target.");
      paidThemeHitTest = await paidTheme.evaluate((element) => {
        window.__foxiesDeckPaidThemeTouchTrace = [];
        for (const type of ["pointerdown", "pointerup", "click"]) {
          element.addEventListener(type, () => window.__foxiesDeckPaidThemeTouchTrace.push(type), { capture: true });
        }
        const rect = element.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
        return {
          rect: rect.toJSON(),
          hitTag: hit?.tagName ?? null,
          hitIsPaidTheme: hit === element || element.contains(hit),
          lockedIndicatorVisible: Boolean(element.querySelector("img[src*='mission-lock-icon']")),
        };
      });
      paidThemeTouchPoint = await dispatchAndroidTouchTap(
        page,
        paidThemeBox.x + paidThemeBox.width / 2,
        paidThemeBox.y + paidThemeBox.height / 2,
      );
      const restriction = page.locator('section[role="dialog"][aria-labelledby="upgrade-dialog-title"]');
      restrictionOpened = await restriction.waitFor({ state: "visible", timeout: 10_000 })
        .then(() => true)
        .catch(() => false);
      if (restrictionOpened) {
        const laterButton = restriction.locator("[data-tutorial-restriction-later]");
        await laterButton.waitFor({ state: "visible", timeout: 10_000 });
        const laterBox = await laterButton.boundingBox();
        if (!laterBox) throw new Error("Paid-theme restriction dismiss button has no Android touch target.");
        restrictionCloseTouchPoint = await dispatchAndroidTouchTap(
          page,
          laterBox.x + laterBox.width / 2,
          laterBox.y + laterBox.height / 2,
        );
        restrictionClosedByTouch = await restriction.waitFor({ state: "hidden", timeout: 10_000 })
          .then(() => true)
          .catch(() => false);
      }
      paidThemePointerTrace = await page.evaluate(() => window.__foxiesDeckPaidThemeTouchTrace ?? []);
      selectedThemeIdAfterRestriction = await page.locator("body").getAttribute("data-theme");
      themeRequestCountAfterRestriction = themeUpdateRequests.length;
    }
    let closeTouchPoint = null;
    let closedByTouch = false;
    let closeButtonHitTest = null;
    let closeTouchTrace = [];
    if (opened) {
      const closeButton = sheet.locator("button[data-mobile-back-close]");
      await page.waitForFunction(() => new Promise((resolve) => {
        const close = document.querySelector('[data-mobile-bottom-sheet][aria-hidden="false"][aria-label="Themes"] button[data-mobile-back-close]');
        const panel = close?.closest("[data-mobile-bottom-sheet-panel]");
        if (!close || !panel) return resolve(false);
        const first = close.getBoundingClientRect();
        const firstTop = panel.getBoundingClientRect().top;
        requestAnimationFrame(() => {
          const second = close.getBoundingClientRect();
          const secondTop = panel.getBoundingClientRect().top;
          const stable = Math.abs(first.x - second.x) < 0.5
            && Math.abs(first.y - second.y) < 0.5
            && Math.abs(firstTop - secondTop) < 0.5;
          resolve(stable && second.width > 0 && second.height > 0 && second.y >= 0 && second.bottom <= innerHeight);
        });
      }), undefined, { timeout: 10_000 }).catch(() => undefined);
      const closeBox = await closeButton.boundingBox();
      if (closeBox) {
        closeButtonHitTest = await closeButton.evaluate((element) => {
          window.__foxiesDeckThemeCloseTouchTrace = [];
          for (const type of ["pointerdown", "pointerup", "click"]) {
            element.addEventListener(type, () => window.__foxiesDeckThemeCloseTouchTrace.push(type), { capture: true });
          }
          const rect = element.getBoundingClientRect();
          const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
          return {
            rect: rect.toJSON(),
            hitTag: hit?.tagName ?? null,
            hitIsCloseButton: hit === element || element.contains(hit),
          };
        });
        closeTouchPoint = await dispatchAndroidTouchTap(
          page,
          closeBox.x + closeBox.width / 2,
          closeBox.y + closeBox.height / 2,
        );
        closeTouchTrace = await page.evaluate(() => window.__foxiesDeckThemeCloseTouchTrace ?? []);
        closedByTouch = await sheet.waitFor({ state: "hidden", timeout: 10_000 })
          .then(() => true)
          .catch(() => false);
      }
    }
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      classification: "theme-picker open/close and free-user paid-theme restriction; no live profile mutation or visual parity",
      interactionMethod: "adb shell input tap through Android InputManager; DOM used only to locate controls and observe state",
      route: await page.evaluate(() => `${location.pathname}${location.search}`),
      landingVisible,
      authenticatedAccountMenuVisible,
      accountMenuSetupSatisfied: requestedSurfaceTest === "theme-picker-touch" || setupAccountMenuClosedByTouch,
      triggerHitTest,
      openTouchPoint,
      interactionDiagnostics,
      opened,
      paidThemeHitTest,
      paidThemeTouchPoint,
      paidThemePointerTrace,
      restrictionOpened,
      restrictionCloseTouchPoint,
      restrictionClosedByTouch,
      selectedThemeIdAfterRestriction,
      themeRequestCountAfterRestriction,
      closeButtonHitTest,
      closeTouchPoint,
      closeTouchTrace,
      closedByTouch,
      pageErrors,
      pass: landingVisible && (requestedSurfaceTest === "theme-picker-touch" || setupAccountMenuClosedByTouch)
        && opened && paidThemeHitTest?.hitIsPaidTheme === true
        && paidThemePointerTrace.includes("pointerdown") && paidThemePointerTrace.includes("pointerup")
        && paidThemePointerTrace.includes("click") && restrictionOpened && restrictionClosedByTouch
        && selectedThemeIdAfterRestriction === "default-dark" && themeRequestCountAfterRestriction === 0
        && closeButtonHitTest?.hitIsCloseButton === true
        && closeTouchTrace.includes("click") && closedByTouch && pageErrors.length === 0,
    };
  } else if (requestedSurfaceTest === "landing-language-touch") {
    const trigger = page.locator("[data-mobile-landing-card-language]");
    await trigger.waitFor({ state: "visible", timeout: 10_000 });
    const triggerBox = await trigger.boundingBox();
    if (!triggerBox) throw new Error("Landing language control has no visible Android touch target.");
    const triggerAndroidProbe = await armAndroidTouchProbe(page, trigger, "landing-language-trigger");
    const triggerHitTest = await trigger.evaluate((element) => {
      window.__foxiesDeckLanguageTouchTrace = [];
      for (const type of ["pointerdown", "pointerup", "click"]) {
        element.addEventListener(type, () => window.__foxiesDeckLanguageTouchTrace.push(type), { capture: true, once: true });
      }
      const rect = element.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return {
        rect: rect.toJSON(),
        hitTag: hit?.tagName ?? null,
        hitHasLanguageControl: Boolean(hit?.closest("[data-mobile-landing-card-language]")),
      };
    });
    const openTouchPoint = await dispatchAndroidTouchTap(
      page,
      triggerBox.x + triggerBox.width / 2,
      triggerBox.y + triggerBox.height / 2,
    );
    await page.waitForTimeout(500);
    const interactionDiagnostics = await page.evaluate(() => ({
      triggerEvents: window.__foxiesDeckLanguageTouchTrace ?? [],
      androidTouchEvents: window.__foxiesDeckAndroidTouchProbes?.["landing-language-trigger"] ?? [],
      sheets: Array.from(document.querySelectorAll("[data-mobile-bottom-sheet]")).map((element) => ({
        label: element.getAttribute("aria-label"),
        ariaHidden: element.getAttribute("aria-hidden"),
        className: element.className,
        rect: element.getBoundingClientRect().toJSON(),
      })),
    }));
    const sheet = page.locator('[data-mobile-bottom-sheet][aria-hidden="false"][aria-label="Select language"]');
    const opened = await sheet.waitFor({ state: "visible", timeout: 10_000 })
      .then(() => true)
      .catch(() => false);
    let closeTouchPoint = null;
    let closedByTouch = false;
    if (opened) {
      const closeButton = sheet.locator("button[data-mobile-back-close]");
      const closeBox = await closeButton.boundingBox();
      if (closeBox) {
        closeTouchPoint = await dispatchAndroidTouchTap(
          page,
          closeBox.x + closeBox.width / 2,
          closeBox.y + closeBox.height / 2,
        );
        closedByTouch = await sheet.waitFor({ state: "hidden", timeout: 10_000 })
          .then(() => true)
          .catch(() => false);
      }
    }
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      classification: "focused learning-language sheet open/close; does not verify language selection or sync",
      interactionMethod: "adb shell input tap through Android InputManager; DOM used only to locate controls and observe state",
      route: await page.evaluate(() => `${location.pathname}${location.search}`),
      landingVisible,
      authenticatedAccountMenuVisible,
      setupAccountMenuClosedByTouch,
      triggerHitTest,
      triggerAndroidProbe,
      openTouchPoint,
      interactionDiagnostics,
      opened,
      closeTouchPoint,
      closedByTouch,
      pageErrors,
      pass: landingVisible && setupAccountMenuClosedByTouch && opened && closedByTouch && pageErrors.length === 0,
    };
  } else if (requestedSurfaceTest === "landing-language-selection-touch") {
    const trigger = page.locator("[data-mobile-landing-card-language]");
    await trigger.waitFor({ state: "visible", timeout: 10_000 });
    const triggerBox = await trigger.boundingBox();
    if (!triggerBox) throw new Error("Landing language control has no visible Android touch target.");
    const triggerAndroidProbe = await armAndroidTouchProbe(page, trigger, "landing-language-trigger");
    const openTouchPoint = await dispatchAndroidTouchTap(
      page,
      triggerBox.x + triggerBox.width / 2,
      triggerBox.y + triggerBox.height / 2,
    );
    const sheet = page.locator('[data-mobile-bottom-sheet][aria-hidden="false"][aria-label="Select language"]');
    const opened = await sheet.waitFor({ state: "visible", timeout: 10_000 }).then(() => true).catch(() => false);
    const frenchOption = sheet.locator('button:has(img[src*="/flags/language/fr.webp"])').first();
    const optionVisible = opened && await frenchOption.waitFor({ state: "visible", timeout: 10_000 })
      .then(() => true)
      .catch(() => false);
    const optionBox = optionVisible ? await waitForStableVisibleTouchTarget(frenchOption) : null;
    if (optionVisible && !optionBox) throw new Error("French language option has no visible Android touch target.");
    const optionHitTest = optionBox ? await frenchOption.evaluate((element) => {
      window.__foxiesDeckLanguageSelectionTouchTrace = [];
      for (const type of ["pointerdown", "pointerup", "click"]) {
        element.addEventListener(type, () => window.__foxiesDeckLanguageSelectionTouchTrace.push(type), { capture: true });
      }
      const rect = element.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return {
        rect: rect.toJSON(),
        hitTag: hit?.tagName ?? null,
        hitIsFrenchOption: hit === element || Boolean(hit?.closest("button") === element),
      };
    }) : null;
    const optionAndroidProbe = optionVisible ? await armAndroidTouchProbe(page, frenchOption, "language-option") : null;
    const selectionTouchPoint = optionBox
      ? await dispatchAndroidTouchTap(page, optionBox.x + optionBox.width / 2, optionBox.y + optionBox.height / 2)
      : null;
    const closedAfterSelection = opened
      && await sheet.waitFor({ state: "hidden", timeout: 10_000 }).then(() => true).catch(() => false);
    const localLanguage = await page.waitForFunction(() => {
      const language = window.localStorage.getItem("foxiesdeck:landing-card-language");
      return language === "fr" ? language : null;
    }, undefined, { timeout: 10_000 }).then((handle) => handle.jsonValue()).catch(() => null);
    const languageLabelUpdated = await page.getByText("French", { exact: true }).first()
      .waitFor({ state: "visible", timeout: 10_000 }).then(() => true).catch(() => false);
    const qaPreferenceRequests = await page.evaluate(() =>
      (window.__FOXIESDECK_QA_PROFILE_PREFERENCE_REQUESTS__ ?? []).map((request) => ({
        field: request.field,
        value: request.value,
        status: request.status,
      })),
    );
    const preferenceRequests = [...profilePreferenceUpdateRequests, ...qaPreferenceRequests];
    const profilePreferenceResponseStatus = apiResponses.find((response) =>
      response.method === "POST" && response.path === "/api/mobile/v1/profile")?.status
      ?? qaPreferenceRequests.at(-1)?.status
      ?? null;
    const selectionTouchTrace = await page.evaluate(() => window.__foxiesDeckLanguageSelectionTouchTrace ?? []);
    const androidTouchEvents = await page.evaluate(() => window.__foxiesDeckAndroidTouchProbes ?? {});
    const frenchOptionTrustedTouchTypes = (androidTouchEvents["language-option"] ?? [])
      .filter((event) => event.trusted)
      .map((event) => event.type);
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      classification: "isolated learning-language selection with local persistence and mocked versioned profile API; no live profile write",
      interactionMethod: "adb shell input tap through Android InputManager; DOM used only to locate controls and observe state",
      route: await page.evaluate(() => `${location.pathname}${location.search}`),
      landingVisible,
      setupAccountMenuClosedByTouch,
      openTouchPoint,
      triggerAndroidProbe,
      opened,
      optionVisible,
      optionHitTest,
      optionAndroidProbe,
      selectionTouchPoint,
      selectionTouchTrace,
      frenchOptionTrustedTouchTypes,
      androidTouchEvents,
      closedAfterSelection,
      localLanguage,
      languageLabelUpdated,
      preferenceRequests,
      qaPreferenceRequests,
      profilePreferenceResponseStatus,
      pageErrors,
      apiPaths,
      apiResponses,
      failedRequests,
      pass: landingVisible && opened && optionVisible
        && optionHitTest?.hitIsFrenchOption
        && selectionTouchTrace.includes("pointerdown") && selectionTouchTrace.includes("pointerup")
        && selectionTouchTrace.includes("click")
        && frenchOptionTrustedTouchTypes.includes("pointerdown")
        && frenchOptionTrustedTouchTypes.includes("pointerup")
        && frenchOptionTrustedTouchTypes.includes("click")
        && closedAfterSelection && localLanguage === "fr"
        && languageLabelUpdated && preferenceRequests.some((request) =>
          request.field === "preferred_language_code" && request.value === "fr")
        && profilePreferenceResponseStatus === 200
        && pageErrors.length === 0,
    };
  } else if (requestedSurfaceTest === "account-menu-touch") {
    const initialExpanded = await accountButton.first().getAttribute("aria-expanded") === "true";
    await waitForStableVisibleTouchTarget(accountButton.first(), 10_000);
    const openingTouchReadiness = await waitForUnobstructedAndroidTouchTarget(accountButton.first());
    const accountButtonAndroidProbe = await armAndroidTouchProbe(page, accountButton.first(), "account-menu-trigger");
    const openTouchPoint = openingTouchReadiness.ready
      ? await dispatchAndroidTouchTap(page, openingTouchReadiness.x, openingTouchReadiness.y)
      : null;
    const menu = page.locator('[role="menu"][aria-hidden="false"]');
    const opened = openingTouchReadiness.ready && await menu.waitFor({ state: "visible", timeout: 10_000 })
      .then(() => true)
      .catch(() => false);
    const emailVisible = opened && await menu.getByText(email, { exact: true }).isVisible().catch(() => false);
    const menuStructure = opened ? await menu.evaluate((element) => {
      const links = Array.from(element.querySelectorAll("a[href]"), (link) => {
        const url = new URL(link.href, location.origin);
        const pathname = url.pathname.replace(/^\/_vite-poc(?=\/|$)/u, "") || "/";
        return { pathname, label: link.textContent?.trim() ?? "" };
      });
      return {
        links,
        hasVibrationSwitch: Boolean(element.querySelector('[role="switch"]')),
        hasLogoutItem: Boolean(element.querySelector('button[role="menuitem"]'))
          && Array.from(element.querySelectorAll('button[role="menuitem"]'))
            .some((button) => /log out/i.test(button.textContent ?? "")),
        hasUnexpectedMobileLinks: links.some(({ pathname }) => ["/profile", "/pricing"].includes(pathname)),
      };
    }) : null;
    const openScreenshotPath = screenshotPath.replace(/\.png$/iu, "-open.png");
    let openScreenshotCaptured = false;
    if (opened) {
      await menu.evaluate(async (element) => {
        await Promise.all(element.getAnimations().map((animation) => animation.finished.catch(() => undefined)));
      });
      openScreenshotCaptured = await page.screenshot({ path: openScreenshotPath, fullPage: false, timeout: 5_000 })
        .then(() => true)
        .catch(() => false);
    }
    let closeTouchPoint = null;
    let closedByTouch = false;
    let closingTouchReadiness = null;
    const originalVibrationPreference = await page.evaluate(() => localStorage.getItem("foxiesdeck:vibration-enabled"));
    const initialVibrationEnabled = opened
      && await menu.locator('[role="switch"]').getAttribute("aria-checked").catch(() => null) === "true";
    const vibrationItem = menu.locator('[role="menuitem"]:has([role="switch"])');
    let vibrationTouchPoint = null;
    let vibrationChanged = false;
    let vibrationPersistedAfterReopen = false;
    let vibrationRestored = false;
    if (opened && menuStructure?.hasVibrationSwitch) {
      await waitForStableVisibleTouchTarget(vibrationItem, 10_000);
      const vibrationReadiness = await waitForUnobstructedAndroidTouchTarget(vibrationItem);
      if (vibrationReadiness.ready) {
        vibrationTouchPoint = await dispatchAndroidTouchTap(page, vibrationReadiness.x, vibrationReadiness.y);
        vibrationChanged = await page.waitForFunction((wasEnabled) => {
          const current = document.querySelector('[role="menu"][aria-hidden="false"] [role="switch"]')
            ?.getAttribute("aria-checked") === "true";
          return current === !wasEnabled
            && localStorage.getItem("foxiesdeck:vibration-enabled") === String(!wasEnabled);
        }, initialVibrationEnabled, { timeout: 5_000 }).then(() => true).catch(() => false);
      }
    }
    if (vibrationChanged) {
      await waitForStableVisibleTouchTarget(accountButton.first(), 10_000);
      const closeBeforeReopen = await waitForUnobstructedAndroidTouchTarget(accountButton.first());
      if (closeBeforeReopen.ready) {
        await dispatchAndroidTouchTap(page, closeBeforeReopen.x, closeBeforeReopen.y);
        await menu.waitFor({ state: "hidden", timeout: 5_000 }).catch(() => undefined);
        await waitForStableVisibleTouchTarget(accountButton.first(), 10_000);
        const reopenReadiness = await waitForUnobstructedAndroidTouchTarget(accountButton.first());
        if (reopenReadiness.ready) {
          await dispatchAndroidTouchTap(page, reopenReadiness.x, reopenReadiness.y);
          await menu.waitFor({ state: "visible", timeout: 5_000 }).catch(() => undefined);
          vibrationPersistedAfterReopen = await page.waitForFunction((wasEnabled) => {
            const current = document.querySelector('[role="menu"][aria-hidden="false"] [role="switch"]')
              ?.getAttribute("aria-checked") === "true";
            return current === !wasEnabled
              && localStorage.getItem("foxiesdeck:vibration-enabled") === String(!wasEnabled);
          }, initialVibrationEnabled, { timeout: 5_000 }).then(() => true).catch(() => false);
        }
      }
      if (vibrationPersistedAfterReopen) {
        const restoreReadiness = await waitForUnobstructedAndroidTouchTarget(vibrationItem);
        if (restoreReadiness.ready) {
          await dispatchAndroidTouchTap(page, restoreReadiness.x, restoreReadiness.y);
          vibrationRestored = await page.waitForFunction((expected) => {
            const current = document.querySelector('[role="menu"][aria-hidden="false"] [role="switch"]')
              ?.getAttribute("aria-checked") === "true";
            const stored = localStorage.getItem("foxiesdeck:vibration-enabled");
            return current === expected.enabled && stored === expected.stored;
          }, {
            enabled: initialVibrationEnabled,
            stored: originalVibrationPreference ?? String(initialVibrationEnabled),
          }, { timeout: 5_000 })
            .then(() => true)
            .catch(() => false);
        }
      }
    }
    if (opened) {
      await waitForStableVisibleTouchTarget(accountButton.first(), 10_000);
      closingTouchReadiness = await waitForUnobstructedAndroidTouchTarget(accountButton.first());
      if (closingTouchReadiness.ready) {
        closeTouchPoint = await dispatchAndroidTouchTap(page, closingTouchReadiness.x, closingTouchReadiness.y);
        closedByTouch = await page.waitForFunction(() => {
          const trigger = document.querySelector('button[aria-haspopup="menu"]');
          return trigger?.getAttribute("aria-expanded") === "false";
      }, undefined, { timeout: 10_000 }).then(() => true).catch(() => false);
      }
    }
    const logoutItem = menu.locator('button[role="menuitem"]').filter({ hasText: /log out/i });
    let logoutTouchPoint = null;
    let logoutRequestBody = null;
    let logoutResponseStatus = null;
    let logoutResponseBody = null;
    let logoutRouteReached = false;
    let logoutTouchEvents = [];
    let qaNetworkIsolationActive = false;
    let logoutApiTrace = [];
    if (closedByTouch && menuStructure?.hasLogoutItem && vibrationRestored) {
      await waitForStableVisibleTouchTarget(accountButton.first(), 10_000);
      const reopenForLogout = await waitForUnobstructedAndroidTouchTarget(accountButton.first());
      if (reopenForLogout.ready) {
        await dispatchAndroidTouchTap(page, reopenForLogout.x, reopenForLogout.y);
        await menu.waitFor({ state: "visible", timeout: 5_000 }).catch(() => undefined);
      }
      if (await menu.isVisible().catch(() => false)) {
        await waitForStableVisibleTouchTarget(logoutItem, 10_000);
        const logoutReadiness = await waitForUnobstructedAndroidTouchTarget(logoutItem);
        if (logoutReadiness.ready) {
          qaNetworkIsolationActive = await page.evaluate(() => window.__FOXIESDECK_QA_ISOLATED__ === true);
          if (!qaNetworkIsolationActive) throw new Error("Refusing account logout test without the packaged QA-only network mock.");
          await page.evaluate(() => {
            const delegate = window.fetch.bind(window);
            window.__foxiesDeckAccountLogoutApiTrace = [];
            window.fetch = async (input, init) => {
              const url = new URL(input instanceof Request ? input.url : String(input), location.href);
              const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
              if (url.pathname !== "/api/mobile/v1/auth-actions" || method !== "POST") {
                return delegate(input, init);
              }
              let requestBody = null;
              try {
                if (typeof init?.body === "string") requestBody = JSON.parse(init.body);
                else if (input instanceof Request) requestBody = await input.clone().json();
              } catch {}
              const valid = requestBody?.operation === "logout" && requestBody.mobileLogout === "1";
              const response = valid
                ? await delegate(input, init)
                : new Response(JSON.stringify({ status: "error", message: "invalid_synthetic_logout_request" }), {
                  status: 400,
                  headers: { "content-type": "application/json" },
                });
              const responseBody = await response.clone().json().catch(() => null);
              window.__foxiesDeckAccountLogoutApiTrace.push({
                path: url.pathname,
                method,
                operation: requestBody?.operation ?? null,
                mobileLogout: requestBody?.mobileLogout ?? null,
                status: response.status,
                responseStatus: responseBody?.status ?? null,
              });
              return response;
            };
          });
          await armAndroidTouchProbe(page, logoutItem, "account-menu-logout");
          logoutTouchPoint = await dispatchAndroidTouchTap(page, logoutReadiness.x, logoutReadiness.y);
          await page.waitForFunction(() => window.__foxiesDeckAccountLogoutApiTrace?.length === 1, undefined, {
            timeout: 10_000,
          }).catch(() => undefined);
          logoutApiTrace = await page.evaluate(() => window.__foxiesDeckAccountLogoutApiTrace ?? []);
          const logoutRequest = logoutApiTrace.at(-1) ?? null;
          logoutResponseStatus = logoutRequest?.status ?? null;
          logoutResponseBody = logoutRequest ? { status: logoutRequest.responseStatus } : null;
          logoutTouchEvents = await page.evaluate(() => window.__foxiesDeckAndroidTouchProbes?.["account-menu-logout"] ?? []);
          logoutRouteReached = await page.waitForFunction(() => /(?:^|\/)login\/?$/u.test(location.pathname), undefined, { timeout: 10_000 })
            .then(() => true)
            .catch(() => false);
        }
      }
    }
    const screenshotCaptured = await page.screenshot({ path: screenshotPath, fullPage: false, timeout: 5_000 })
      .then(() => true)
      .catch(() => false);
    const accountTouchEvents = await page.evaluate(() => window.__foxiesDeckAndroidTouchProbes?.["account-menu-trigger"] ?? []);
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      classification: "focused account-menu acceptance: real Android open/close, mobile links, local vibration preference persistence and mocked logout API; settings/password destination screens are separate surfaces",
      interactionMethod: "adb shell input tap through Android InputManager; DOM used only to locate controls and observe state",
      route: await page.evaluate(() => `${location.pathname}${location.search}`),
      landingVisible,
      initialExpanded,
      accountButtonAndroidProbe,
      openingTouchReadiness,
      openTouchPoint,
      accountTouchEvents,
      opened,
      emailVisible,
      menuStructure,
      openScreenshotCaptured,
      openScreenshotPath: path.relative(root, openScreenshotPath),
      originalVibrationPreference,
      initialVibrationEnabled,
      vibrationTouchPoint,
      vibrationChanged,
      vibrationPersistedAfterReopen,
      vibrationRestored,
      closeTouchPoint,
      closingTouchReadiness,
      closedByTouch,
      logoutTouchPoint,
      logoutTouchEvents,
      qaNetworkIsolationActive,
      logoutApiTrace,
      logoutResponseStatus,
      logoutResponseBody,
      logoutRouteReached,
      screenshotCaptured,
      pageErrors,
      screenshotPath: path.relative(root, screenshotPath),
      pass: landingVisible && !initialExpanded && opened && emailVisible && openScreenshotCaptured
        && menuStructure?.links.some(({ pathname }) => pathname === "/account/settings")
        && menuStructure?.links.some(({ pathname }) => pathname === "/account/update-password")
        && menuStructure?.links.some(({ pathname }) => pathname === "/contact")
        && menuStructure?.hasVibrationSwitch && menuStructure?.hasLogoutItem
        && !menuStructure?.hasUnexpectedMobileLinks
        && vibrationChanged && vibrationPersistedAfterReopen && vibrationRestored
        && closedByTouch && logoutTouchPoint !== null
        && logoutTouchEvents.some((event) => event.type === "pointerdown" && event.trusted)
        && logoutTouchEvents.some((event) => event.type === "pointerup" && event.trusted)
        && logoutTouchEvents.some((event) => event.type === "click" && event.trusted)
        && qaNetworkIsolationActive && logoutApiTrace.length === 1
        && logoutApiTrace[0]?.path === "/api/mobile/v1/auth-actions"
        && logoutApiTrace[0]?.method === "POST"
        && logoutApiTrace[0]?.operation === "logout" && logoutApiTrace[0]?.mobileLogout === "1"
        && logoutResponseStatus === 200 && logoutResponseBody?.status === "success"
        && logoutRouteReached && pageErrors.length === 0,
    };
  } else if (requestedSurfaceTest === "draw-overlay-touch" || requestedSurfaceTest === "draw-overlay-android-back") {
    const drawTarget = page.locator('[data-tutorial-target="landing-draw-cards"]');
    await drawTarget.waitFor({ state: "visible", timeout: 20_000 });
    const drawTargetBox = await drawTarget.boundingBox();
    if (!drawTargetBox) throw new Error("Draw-card control has no visible Android WebView touch target.");
    let overlayOpened = false;
    let overlayClosed = false;
    let openTouchPoint = null;
    let closeTouchPoint = null;
    let closeTouchDispatched = false;
    let androidBackDispatched = false;
    let androidBackKeptAppForeground = false;
    openTouchPoint = await dispatchAndroidTouchTap(
      page,
      drawTargetBox.x + drawTargetBox.width / 2,
      drawTargetBox.y + drawTargetBox.height / 2,
    );
    const drawOverlay = page.locator('[data-tutorial-layer="draw-cards"]');
    overlayOpened = await drawOverlay.waitFor({ state: "visible", timeout: 10_000 })
      .then(() => true)
      .catch(() => false);
    if (overlayOpened) {
      if (requestedSurfaceTest === "draw-overlay-android-back") {
        const serial = process.env.FOXIESDECK_ANDROID_DEVICE_SERIAL ?? "emulator-5554";
        execFileSync("adb", ["-s", serial, "shell", "input", "keyevent", "4"], { windowsHide: true, stdio: "pipe" });
        androidBackDispatched = true;
        overlayClosed = await drawOverlay.waitFor({ state: "hidden", timeout: 10_000 })
          .then(() => true)
          .catch(() => false);
        const foreground = execFileSync("adb", ["-s", serial, "shell", "dumpsys", "activity", "activities"], {
          windowsHide: true,
          encoding: "utf8",
          stdio: "pipe",
        });
        const expectedPackage = process.env.FOXIESDECK_ANDROID_PACKAGE_NAME ?? "com.LigidTools.Glidecore.vitefullqa2";
        androidBackKeptAppForeground = foreground
          .split(/\r?\n/u)
          .some((line) => line.includes("topResumedActivity=") && line.includes(expectedPackage));
      } else {
        const closeButton = drawOverlay.locator("button[data-mobile-back-close]");
        await waitForStableVisibleTouchTarget(closeButton);
        const closeBox = await closeButton.boundingBox();
        if (closeBox) {
          closeTouchPoint = await dispatchAndroidTouchTap(
            page,
            closeBox.x + closeBox.width / 2,
            closeBox.y + closeBox.height / 2,
          );
          closeTouchDispatched = true;
          overlayClosed = await drawOverlay.waitFor({ state: "hidden", timeout: 10_000 })
            .then(() => true)
            .catch(() => false);
        }
      }
    }
    await page.screenshot({ path: screenshotPath, fullPage: false });
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      classification: requestedSurfaceTest === "draw-overlay-android-back"
        ? "focused Android system-back dismissal of the draw sheet; not general navigation/back-stack acceptance"
        : "focused draw-sheet touch open/close; not full card-draw acceptance",
      interactionMethod: requestedSurfaceTest === "draw-overlay-android-back"
        ? "sheet opened by ADB touchscreen tap; closed by Android KEYCODE_BACK through the native-to-WebView bridge"
        : "adb shell input tap through Android InputManager; automated touch injection on the configured device, not a manual finger tap",
      route: await page.evaluate(() => `${location.pathname}${location.search}`),
      viewport: await page.evaluate(() => ({ width: innerWidth, height: innerHeight, devicePixelRatio })),
      landingVisible,
      authenticatedAccountMenuVisible,
      drawTargetVisible: true,
      touchInputDispatched: openTouchPoint !== null,
      openTouchPoint,
      drawOverlayOpened: overlayOpened,
      androidBackDispatched,
      androidBackKeptAppForeground,
      closeTouchDispatched,
      closeTouchPoint,
      drawOverlayClosed: overlayClosed,
      drawOverlayClosedByTouch: requestedSurfaceTest === "draw-overlay-touch" ? overlayClosed : null,
      pageErrors,
      screenshotPath: path.relative(root, screenshotPath),
      pass: landingVisible && authenticatedAccountMenuVisible && overlayOpened && overlayClosed
        && (requestedSurfaceTest !== "draw-overlay-android-back" || (androidBackDispatched && androidBackKeptAppForeground))
        && pageErrors.length === 0,
    };
  } else if (requestedSurfaceTest === "card-swipe-add-touch") {
    const drawTarget = page.locator('[data-tutorial-target="landing-draw-cards"]');
    const slowConnectionPrompt = page.locator('[data-slow-connection-prompt="true"]');
    let slowConnectionPromptObserved = false;
    let slowConnectionPromptDismissedByTouch = false;
    let slowConnectionPromptTouchTrace = [];
    let slowConnectionPromptTouchPoint = null;
    let drawTargetDiagnostics = null;
    let drawTargetTrace = [];
    let openTouchPoint = null;
    let drawStateScreenshotCaptured = null;
    let overlayOpened = false;
    let swipeLayerIndex = null;
    let overlayLayerDiagnostics = [];
    let overlayOpenedAfterDiagnosticWait = false;
    let overlayWaitAfterTimeoutMs = 0;
    let jsResourcesBeforeDrawOpen = [];
    let jsResourcesAfterDrawOpen = [];
    let overlayOpenTrace = { states: [], longTasks: [] };
    const swipeLayerSelector = '[data-tutorial-layer="draw-cards"]';
    let swipeLayer = page.locator(swipeLayerSelector).first();
    slowConnectionPromptObserved = await slowConnectionPrompt.isVisible().catch(() => false);
    if (slowConnectionPromptObserved) {
      const continueOnlineButton = slowConnectionPrompt.locator("button").nth(1);
      await continueOnlineButton.waitFor({ state: "visible", timeout: 5_000 });
      const continueOnlineBox = await continueOnlineButton.boundingBox();
      if (!continueOnlineBox) throw new Error("Swipe flow slow-connection prompt has no Android touch bounds.");
      await continueOnlineButton.evaluate((element) => {
        window.__foxiesDeckSwipeSlowPromptTouchTrace = [];
        for (const type of ["pointerdown", "pointerup", "click"]) {
          element.addEventListener(type, (event) => window.__foxiesDeckSwipeSlowPromptTouchTrace.push({
            type,
            trusted: event.isTrusted,
          }), { capture: true });
        }
      });
      slowConnectionPromptTouchPoint = await dispatchAndroidTouchTap(
        page,
        continueOnlineBox.x + continueOnlineBox.width / 2,
        continueOnlineBox.y + continueOnlineBox.height / 2,
      );
      slowConnectionPromptDismissedByTouch = await slowConnectionPrompt.waitFor({ state: "hidden", timeout: 8_000 })
        .then(() => true)
        .catch(() => false);
      slowConnectionPromptTouchTrace = await page.evaluate(() => window.__foxiesDeckSwipeSlowPromptTouchTrace ?? []);
    }
    if (landingDataReady && (!slowConnectionPromptObserved || slowConnectionPromptDismissedByTouch)) {
      await drawTarget.waitFor({ state: "visible", timeout: 20_000 });
      await waitForStableVisibleTouchTarget(drawTarget);
      const readLocalJavaScriptResources = () => page.evaluate(() => performance.getEntriesByType("resource")
        .filter((entry) => entry.name.startsWith(`${location.origin}/_vite-poc/`) && /\.js(?:$|\?)/u.test(entry.name))
        .map((entry) => ({
          path: new URL(entry.name).pathname,
          durationMs: Math.round(entry.duration),
          transferSize: entry.transferSize,
          decodedBodySize: entry.decodedBodySize,
          initiatorType: entry.initiatorType,
        })));
      jsResourcesBeforeDrawOpen = await readLocalJavaScriptResources();
      const drawTargetBox = await drawTarget.boundingBox();
      if (!drawTargetBox) throw new Error("Draw-card control has no visible Android touch target.");
      drawTargetDiagnostics = await drawTarget.evaluate((element) => {
        window.__foxiesDeckDrawTriggerTouchTrace = [];
        for (const type of ["pointerdown", "pointerup", "click"]) {
          element.addEventListener(type, (event) => window.__foxiesDeckDrawTriggerTouchTrace.push({
            type,
            trusted: event.isTrusted,
          }), { capture: true });
        }
        const rect = element.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
        const style = getComputedStyle(element);
        return {
          rect: rect.toJSON(),
          hitTag: hit?.tagName ?? null,
          hitIsDrawTarget: hit === element || element.contains(hit),
          disabled: element.matches(":disabled"),
          pointerEvents: style.pointerEvents,
          ariaExpanded: element.getAttribute("aria-expanded"),
        };
      });
      await page.evaluate(() => {
        window.__foxiesDeckSwipeOpenTrace = [];
        window.__foxiesDeckSwipeOpenLongTasks = [];
        const record = () => {
          const states = Array.from(document.querySelectorAll('[data-tutorial-layer="draw-cards"]'), (layer) => {
            const rect = layer.getBoundingClientRect();
            const style = getComputedStyle(layer);
            const card = layer.querySelector("[data-card-swipe-card]");
            return {
              ariaHidden: layer.getAttribute("aria-hidden"),
              phase: layer.getAttribute("data-card-swipe-phase"),
              entryComplete: layer.getAttribute("data-card-swipe-entry-complete"),
              visibility: style.visibility,
              display: style.display,
              opacity: style.opacity,
              rect: { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) },
              cardPresent: Boolean(card),
              cardText: card?.textContent?.trim().slice(0, 100) ?? null,
            };
          });
          const signature = JSON.stringify(states);
          const trace = window.__foxiesDeckSwipeOpenTrace;
          if (trace.at(-1)?.signature !== signature) trace.push({ at: Math.round(performance.now()), signature, states });
        };
        const observer = new MutationObserver(record);
        observer.observe(document.documentElement, {
          subtree: true,
          childList: true,
          attributes: true,
          attributeFilter: ["aria-hidden", "data-card-swipe-phase", "data-card-swipe-entry-complete", "class", "style"],
        });
        window.__foxiesDeckSwipeOpenMutationObserver = observer;
        if (typeof PerformanceObserver === "function" && PerformanceObserver.supportedEntryTypes?.includes("longtask")) {
          const longTaskObserver = new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              window.__foxiesDeckSwipeOpenLongTasks.push({
                startTime: Math.round(entry.startTime),
                durationMs: Math.round(entry.duration),
                attribution: entry.attribution?.map((item) => item.name) ?? [],
              });
            }
          });
          longTaskObserver.observe({ type: "longtask", buffered: true });
          window.__foxiesDeckSwipeOpenLongTaskObserver = longTaskObserver;
        }
        record();
      });
      openTouchPoint = await dispatchAndroidTouchTap(
        page,
        drawTargetBox.x + drawTargetBox.width / 2,
        drawTargetBox.y + drawTargetBox.height / 2,
      );
      let visibleLayer = await page.waitForFunction(() => {
        const layers = Array.from(document.querySelectorAll('[data-tutorial-layer="draw-cards"]'));
        const index = layers.findIndex((layer) => layer.getAttribute("aria-hidden") === "false"
          && layer.getAttribute("data-card-swipe-phase") === "open");
        return index >= 0 ? index + 1 : false;
      }, undefined, { timeout: 10_000, polling: 50 }).catch(() => null);
      if (!visibleLayer) {
        const diagnosticWaitStartedAt = Date.now();
        visibleLayer = await page.waitForFunction(() => {
          const layers = Array.from(document.querySelectorAll('[data-tutorial-layer="draw-cards"]'));
          const index = layers.findIndex((layer) => layer.getAttribute("aria-hidden") === "false"
            && layer.getAttribute("data-card-swipe-phase") === "open");
          return index >= 0 ? index + 1 : false;
        }, undefined, { timeout: 8_000, polling: 50 }).catch(() => null);
        overlayWaitAfterTimeoutMs = Date.now() - diagnosticWaitStartedAt;
        overlayOpenedAfterDiagnosticWait = Boolean(visibleLayer);
      }
      if (visibleLayer) {
        swipeLayerIndex = (await visibleLayer.jsonValue()) - 1;
        swipeLayer = page.locator(swipeLayerSelector).nth(swipeLayerIndex);
        overlayOpened = true;
      }
      overlayLayerDiagnostics = await page.evaluate(() => Array.from(
        document.querySelectorAll('[data-tutorial-layer="draw-cards"]'),
        (layer, index) => {
          const rect = layer.getBoundingClientRect();
          const style = getComputedStyle(layer);
          const card = layer.querySelector("[data-card-swipe-card]");
          return {
            index,
            ariaHidden: layer.getAttribute("aria-hidden"),
            phase: layer.getAttribute("data-card-swipe-phase"),
            entryComplete: layer.getAttribute("data-card-swipe-entry-complete"),
            display: style.display,
            visibility: style.visibility,
            opacity: style.opacity,
            rect: rect.toJSON(),
            cardPresent: Boolean(card),
            cardRect: card?.getBoundingClientRect().toJSON() ?? null,
          };
        },
      ));
      overlayOpenTrace = await page.evaluate(() => {
        window.__foxiesDeckSwipeOpenMutationObserver?.disconnect();
        window.__foxiesDeckSwipeOpenLongTaskObserver?.disconnect();
        return {
          states: window.__foxiesDeckSwipeOpenTrace ?? [],
          longTasks: window.__foxiesDeckSwipeOpenLongTasks ?? [],
        };
      });
      jsResourcesAfterDrawOpen = await readLocalJavaScriptResources();
      drawTargetTrace = await page.evaluate(() => window.__foxiesDeckDrawTriggerTouchTrace ?? []);
      drawStateScreenshotCaptured = await page.screenshot({ path: screenshotPath, fullPage: false, timeout: 10_000 })
        .then(() => true).catch(() => false);
    }
    const swipeCard = swipeLayer.locator("[data-card-swipe-card]");
    const cardReady = overlayOpened && await page.waitForFunction((index) => {
      const layer = document.querySelectorAll('[data-tutorial-layer="draw-cards"]')[index];
      const card = layer?.querySelector("[data-card-swipe-card]");
      return layer?.getAttribute("data-card-swipe-phase") === "open"
        && layer.getAttribute("data-card-swipe-entry-complete") === "true"
        && layer.getAttribute("data-card-swipe-incoming-state") === "idle"
        && card !== null
        && !card.classList.contains("pointer-events-none");
    }, swipeLayerIndex, { timeout: 20_000 }).then(() => true).catch(() => false);
    let swipeGesture = null;
    let swipeTrace = [];
    let mutationObserved = false;
    let mutationStatus = null;
    let mutationWaitError = null;
    let persistedLocally = false;
    let tierBehaviorRecorded = false;
    let selectedCardTier = null;
    let selectedCardText = null;
    let mutatedSourceKey = null;
    let mutationRequest = null;
    let skipGesture = null;
    let skipTrace = [];
    let skipCardReady = false;
    let skipProducedNoMutation = false;
    let skipLeftTierHistoryUnchanged = false;
    let skippedCardText = null;
    let skipMutationCountBefore = null;
    let skipMutationCountAfter = null;
    let overlayClosedByTouch = false;
    let closeTouchPoint = null;
    if (cardReady) {
      const swipeCardBox = await swipeCard.boundingBox();
      if (!swipeCardBox) throw new Error("Ready swipe card has no visible Android touch target.");
      selectedCardTier = await swipeCard.locator('[data-testid="card-tier-badge"]').textContent();
      selectedCardText = (await swipeCard.innerText()).slice(0, 120);
      const startX = swipeCardBox.x + swipeCardBox.width / 2;
      const startY = swipeCardBox.y + swipeCardBox.height / 2;
      const endX = Math.min(await page.evaluate(() => window.innerWidth - 10), startX + 180);
      if (endX - startX < 112) throw new Error(`The Android viewport cannot fit the minimum right-swipe distance: ${JSON.stringify({ startX, endX })}`);
      await swipeCard.evaluate((element) => {
        window.__foxiesDeckSwipeTouchTrace = [];
        for (const type of ["pointerdown", "pointermove", "pointerup", "pointercancel"]) {
          element.addEventListener(type, () => window.__foxiesDeckSwipeTouchTrace.push(type), { capture: true });
        }
      });
      const mutationResponse = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.origin === appOrigin
          && url.pathname === "/api/mobile/v1/mutate"
          && response.request().method() === "POST";
      }, { timeout: 20_000 }).then(
        (response) => ({ response }),
        (error) => ({ error: error instanceof Error ? error.message : String(error) }),
      );
      try {
        swipeGesture = await dispatchAndroidTouchSwipe(page, startX, startY, endX, startY, 450);
      } catch (error) {
        swipeGesture = { error: error instanceof Error ? error.message : String(error) };
      }
      swipeTrace = await page.evaluate(() => window.__foxiesDeckSwipeTouchTrace ?? []).catch(() => []);
      const mutationResult = await mutationResponse;
      if (mutationResult.response) {
        mutationStatus = mutationResult.response.status();
        mutationRequest = mutationResult.response.request().postDataJSON();
        mutatedSourceKey = mutationRequest?.sourceKey ?? null;
        mutationObserved = mutationRequest?.operation === "add_card" && typeof mutatedSourceKey === "string";
      } else {
        mutationWaitError = mutationResult.error;
      }
      if (mutationObserved) {
        persistedLocally = await page.waitForFunction((sourceKey) => {
          try {
            const persisted = JSON.parse(localStorage.getItem("foxiesdeck:v3") ?? "null");
            return Array.isArray(persisted?.state?.cards)
              && persisted.state.cards.some((card) => card.cardId === sourceKey && card.status === "active");
          } catch {
            return false;
          }
        }, mutatedSourceKey, { timeout: 10_000 }).then(() => true).catch(() => false);
        tierBehaviorRecorded = await page.waitForFunction(({ ownerId, languageCode, tier }) => {
          try {
            const key = `foxiesdeck:card-swipe-tier-behavior:v1:${encodeURIComponent(ownerId)}:${languageCode}`;
            const stored = JSON.parse(localStorage.getItem(key) ?? "null");
            return stored?.version === 1 && stored.recentAddedTiers?.at(-1) === tier;
          } catch {
            return false;
          }
        }, { ownerId: userId, languageCode: profile.preferredLanguageCode, tier: selectedCardTier?.trim() }, { timeout: 5_000 })
          .then(() => true)
          .catch(() => false);
      }
      if (mutationObserved && persistedLocally && tierBehaviorRecorded) {
        skipCardReady = await page.waitForFunction(({ previousCardText, layerIndex }) => {
          const layer = document.querySelectorAll('[data-tutorial-layer="draw-cards"]')[layerIndex];
          const card = layer?.querySelector("[data-card-swipe-card]");
          return layer?.getAttribute("data-card-swipe-phase") === "open"
            && layer.getAttribute("data-card-swipe-incoming-state") === "idle"
            && card !== null
            && !card.classList.contains("pointer-events-none")
            && (card.textContent ?? "").slice(0, 120) !== previousCardText;
        }, { previousCardText: selectedCardText, layerIndex: swipeLayerIndex }, { timeout: 15_000 }).then(() => true).catch(() => false);
        if (skipCardReady) {
          const nextCard = swipeLayer.locator("[data-card-swipe-card]");
          const nextCardBox = await nextCard.boundingBox();
          if (!nextCardBox) throw new Error("Next card after the accepted swipe has no touch bounds.");
          skippedCardText = (await nextCard.innerText()).slice(0, 120);
          const skipStartX = nextCardBox.x + nextCardBox.width / 2;
          const skipStartY = nextCardBox.y + nextCardBox.height / 2;
          const skipEndX = Math.max(10, skipStartX - 180);
          if (skipStartX - skipEndX < 112) throw new Error(`The Android viewport cannot fit the minimum left-swipe distance: ${JSON.stringify({ skipStartX, skipEndX })}`);
          skipMutationCountBefore = apiResponses.filter((item) => item.method === "POST" && item.path === "/api/mobile/v1/mutate").length;
          const tierHistoryBeforeSkip = await page.evaluate(({ ownerId, languageCode }) => {
            try {
              const key = `foxiesdeck:card-swipe-tier-behavior:v1:${encodeURIComponent(ownerId)}:${languageCode}`;
              return JSON.parse(localStorage.getItem(key) ?? "null")?.recentAddedTiers ?? null;
            } catch {
              return null;
            }
          }, { ownerId: userId, languageCode: profile.preferredLanguageCode });
          await nextCard.evaluate((element) => {
            window.__foxiesDeckSwipeTouchTrace = [];
            for (const type of ["pointerdown", "pointermove", "pointerup", "pointercancel"]) {
              element.addEventListener(type, () => window.__foxiesDeckSwipeTouchTrace.push(type), { capture: true });
            }
          });
          skipGesture = await dispatchAndroidTouchSwipe(page, skipStartX, skipStartY, skipEndX, skipStartY, 450);
          skipTrace = await page.evaluate(() => window.__foxiesDeckSwipeTouchTrace ?? []);
          await page.waitForTimeout(1_250);
          skipMutationCountAfter = apiResponses.filter((item) => item.method === "POST" && item.path === "/api/mobile/v1/mutate").length;
          const tierHistoryAfterSkip = await page.evaluate(({ ownerId, languageCode }) => {
            try {
              const key = `foxiesdeck:card-swipe-tier-behavior:v1:${encodeURIComponent(ownerId)}:${languageCode}`;
              return JSON.parse(localStorage.getItem(key) ?? "null")?.recentAddedTiers ?? null;
            } catch {
              return null;
            }
          }, { ownerId: userId, languageCode: profile.preferredLanguageCode });
          skipProducedNoMutation = skipMutationCountBefore === skipMutationCountAfter;
          skipLeftTierHistoryUnchanged = Array.isArray(tierHistoryBeforeSkip)
            && JSON.stringify(tierHistoryBeforeSkip) === JSON.stringify(tierHistoryAfterSkip);
        }
      }
    }
    const closeButton = swipeLayer.locator("button[data-mobile-back-close]");
    if (overlayOpened && await closeButton.isVisible().catch(() => false)) {
      const closeBox = await closeButton.boundingBox();
      if (closeBox) {
        closeTouchPoint = await dispatchAndroidTouchTap(
          page,
          closeBox.x + closeBox.width / 2,
          closeBox.y + closeBox.height / 2,
        );
        overlayClosedByTouch = await swipeLayer.waitFor({ state: "hidden", timeout: 10_000 }).then(() => true).catch(() => false);
      }
    }
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      classification: "isolated real Android right-add/left-skip swipe, mocked mutation, local inventory, and tier-history probe; no live backend or visual parity",
      interactionMethod: "adb shell input swipe through Android InputManager; DOM used only to locate the card and observe state",
      route: await page.evaluate(() => `${location.pathname}${location.search}`).catch(() => null),
      viewport: await page.evaluate(() => ({ width: innerWidth, height: innerHeight, devicePixelRatio })).catch(() => null),
      landingVisible,
      landingDataReady,
      authenticatedAccountMenuVisible,
      accountMenuSetupSatisfied: requestedSurfaceTest === "card-swipe-add-touch" ? !authenticatedAccountMenuVisible : null,
      slowConnectionPromptObserved,
      slowConnectionPromptDismissedByTouch,
      slowConnectionPromptTouchPoint,
      slowConnectionPromptTouchTrace,
      drawTargetDiagnostics,
      drawTargetTrace,
      drawStateScreenshotCaptured,
      overlayLayerDiagnostics,
      overlayOpenedAfterDiagnosticWait,
      overlayWaitAfterTimeoutMs,
      jsResourcesBeforeDrawOpen,
      jsResourcesAfterDrawOpen,
      overlayOpenTrace,
      swipeLayerIndex,
      openTouchPoint,
      overlayOpened,
      cardReady,
      selectedCardTier,
      selectedCardText,
      swipeGesture,
      swipeTrace,
      mutationObserved,
      mutationStatus,
      mutationWaitError,
      mutatedSourceKey,
      mutationRequest: mutationRequest ? { operation: mutationRequest.operation, sourceKey: mutationRequest.sourceKey } : null,
      persistedLocally,
      tierBehaviorRecorded,
      skipCardReady,
      skippedCardText,
      skipGesture,
      skipTrace,
      skipMutationCountBefore,
      skipMutationCountAfter,
      skipProducedNoMutation,
      skipLeftTierHistoryUnchanged,
      closeTouchPoint,
      overlayClosedByTouch,
      pageErrors,
      pass: landingVisible && landingDataReady && (requestedSurfaceTest === "card-swipe-add-touch"
        ? !authenticatedAccountMenuVisible
        : authenticatedAccountMenuVisible) && overlayOpened && cardReady
        && (!slowConnectionPromptObserved || (slowConnectionPromptDismissedByTouch
          && slowConnectionPromptTouchTrace.some((event) => event.type === "click" && event.trusted === true)))
        && drawTargetDiagnostics?.hitIsDrawTarget === true
        && drawTargetTrace.some((event) => event.type === "click" && event.trusted === true)
        && swipeTrace.includes("pointerdown") && swipeTrace.includes("pointermove") && swipeTrace.includes("pointerup")
        && mutationObserved && mutationStatus === 200 && persistedLocally && tierBehaviorRecorded
        && skipCardReady && skipTrace.includes("pointerdown") && skipTrace.includes("pointermove") && skipTrace.includes("pointerup")
        && skipProducedNoMutation && skipLeftTierHistoryUnchanged
        && overlayClosedByTouch && pageErrors.length === 0,
    };
  } else if (requestedSurfaceTest === "custom-card-create-touch") {
    const customCardTrigger = page.locator('[data-tutorial-target="landing-create-card"]');
    await customCardTrigger.waitFor({ state: "visible", timeout: 20_000 });
    const readLocalJavaScriptResources = () => page.evaluate(() => performance.getEntriesByType("resource")
      .filter((entry) => entry.name.startsWith(`${location.origin}/_vite-poc/`) && /\.js(?:$|\?)/u.test(entry.name))
      .map((entry) => ({
        path: new URL(entry.name).pathname,
        durationMs: Math.round(entry.duration),
        transferSize: entry.transferSize,
        decodedBodySize: entry.decodedBodySize,
        initiatorType: entry.initiatorType,
      })));
    const jsResourcesBeforeCustomSheet = await readLocalJavaScriptResources();
    await page.evaluate(() => {
      window.__foxiesDeckCustomCardPresentationTrace = [];
      window.__foxiesDeckCustomCardLongTasks = [];
      const readState = () => {
        const sheet = document.querySelector('[data-mobile-bottom-sheet][data-tutorial-layer="custom-card"]');
        const panel = sheet?.querySelector("[data-mobile-bottom-sheet-panel]");
        if (!sheet || !panel) return null;
        const rootStyle = getComputedStyle(sheet);
        const panelStyle = getComputedStyle(panel);
        const rootRect = sheet.getBoundingClientRect();
        const panelRect = panel.getBoundingClientRect();
        return {
          elapsedMs: Math.round(performance.now()),
          ariaHidden: sheet.getAttribute("aria-hidden"),
          rootVisibility: rootStyle.visibility,
          panelVisibility: panelStyle.visibility,
          enteredTransform: panelStyle.transform,
          panelY: Math.round(panelRect.y),
          panelHeight: Math.round(panelRect.height),
          rootHeight: Math.round(rootRect.height),
        };
      };
      const record = () => {
        const state = readState();
        if (!state) return;
        const trace = window.__foxiesDeckCustomCardPresentationTrace;
        const previous = trace.at(-1);
        if (!previous || JSON.stringify(previous) !== JSON.stringify(state)) trace.push(state);
      };
      const mutationObserver = new MutationObserver(record);
      mutationObserver.observe(document.documentElement, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ["aria-hidden", "class", "style"],
      });
      window.__foxiesDeckCustomCardMutationObserver = mutationObserver;
      if (typeof PerformanceObserver === "function" && PerformanceObserver.supportedEntryTypes?.includes("longtask")) {
        const longTaskObserver = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            window.__foxiesDeckCustomCardLongTasks.push({
              startTime: Math.round(entry.startTime),
              durationMs: Math.round(entry.duration),
              attribution: entry.attribution?.map((item) => item.name) ?? [],
            });
          }
        });
        longTaskObserver.observe({ type: "longtask", buffered: true });
        window.__foxiesDeckCustomCardLongTaskObserver = longTaskObserver;
      }
      record();
    });
    await customCardTrigger.evaluate((element) => {
      window.__foxiesDeckCustomCardOpenTouchTrace = [];
      for (const type of ["pointerdown", "pointerup", "click"]) {
        element.addEventListener(type, (event) => window.__foxiesDeckCustomCardOpenTouchTrace.push({
          type,
          trusted: event.isTrusted,
          targetTag: event.target instanceof Element ? event.target.tagName : null,
        }), { capture: true });
      }
    });
    const triggerBox = await customCardTrigger.boundingBox();
    if (!triggerBox) throw new Error("Custom-card trigger has no visible Android touch target.");
    const sheetOpenStartedAt = Date.now();
    const openTouchPoint = await dispatchAndroidTouchTap(
      page,
      triggerBox.x + triggerBox.width / 2,
      triggerBox.y + triggerBox.height / 2,
    );
    const customSheet = page.locator('[data-mobile-bottom-sheet][data-tutorial-layer="custom-card"][aria-hidden="false"]').first();
    const sheetOpened = await page.waitForFunction(() => {
      const sheet = document.querySelector('[data-mobile-bottom-sheet][data-tutorial-layer="custom-card"][aria-hidden="false"]');
      const panel = sheet?.querySelector("[data-mobile-bottom-sheet-panel]");
      const input = document.querySelector("#mobile-custom-term");
      if (!sheet || !panel || !input) return false;
      const panelRect = panel.getBoundingClientRect();
      const inputRect = input.getBoundingClientRect();
      const inputHit = document.elementFromPoint(inputRect.x + inputRect.width / 2, inputRect.y + inputRect.height / 2);
      return panelRect.width > 0 && panelRect.height > 0 && inputRect.width > 0 && inputRect.height > 0
        && (inputHit === input || input.contains(inputHit));
    }, undefined, { timeout: 10_000 }).then(() => true).catch(() => false);
    const sheetOpenElapsedMs = Date.now() - sheetOpenStartedAt;
    const allBottomSheetSnapshot = await page.evaluate(() => Array.from(
      document.querySelectorAll("[data-mobile-bottom-sheet]"),
    ).map((element) => {
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      const panel = element.querySelector("[data-mobile-bottom-sheet-panel]");
      const panelStyle = panel ? getComputedStyle(panel) : null;
      const panelRect = panel?.getBoundingClientRect();
      const input = element.querySelector("#mobile-custom-term");
      const inputRect = input?.getBoundingClientRect();
      const inputHit = inputRect
        ? document.elementFromPoint(inputRect.x + inputRect.width / 2, inputRect.y + inputRect.height / 2)
        : null;
      return {
        tutorialLayer: element.getAttribute("data-tutorial-layer"),
        ariaLabel: element.getAttribute("aria-label"),
        ariaHidden: element.getAttribute("aria-hidden"),
        visibility: style.visibility,
        display: style.display,
        opacity: style.opacity,
        rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        panelVisibility: panelStyle?.visibility ?? null,
        panelRect: panelRect ? { x: panelRect.x, y: panelRect.y, width: panelRect.width, height: panelRect.height } : null,
        inputCount: element.querySelectorAll("#mobile-custom-term").length,
        inputRect: inputRect ? { x: inputRect.x, y: inputRect.y, width: inputRect.width, height: inputRect.height } : null,
        inputHitTarget: inputHit instanceof HTMLElement ? `${inputHit.tagName.toLowerCase()}${inputHit.id ? `#${inputHit.id}` : ""}` : null,
      };
    }));
    const sheetVisibleAfterDiagnosticWait = sheetOpened || await page.waitForFunction(() => {
      const sheet = document.querySelector('[data-mobile-bottom-sheet][data-tutorial-layer="custom-card"]');
      const panel = sheet?.querySelector("[data-mobile-bottom-sheet-panel]");
      if (!sheet || !panel) return false;
      const rect = panel.getBoundingClientRect();
      const style = getComputedStyle(sheet);
      return style.visibility === "visible" && rect.height > 0 && rect.bottom > 0 && rect.top < innerHeight;
    }, undefined, { timeout: 5_000 }).then(() => true).catch(() => false);
    const jsResourcesAfterCustomSheet = await readLocalJavaScriptResources();
    const presentationTrace = await page.evaluate(() => {
      window.__foxiesDeckCustomCardMutationObserver?.disconnect();
      window.__foxiesDeckCustomCardLongTaskObserver?.disconnect();
      return {
        states: window.__foxiesDeckCustomCardPresentationTrace ?? [],
        longTasks: window.__foxiesDeckCustomCardLongTasks ?? [],
      };
    });
    const customCardOpenTouchTrace = await page.evaluate(() => window.__foxiesDeckCustomCardOpenTouchTrace ?? []);
    const sheetDomSnapshot = await page.evaluate(() => Array.from(
      document.querySelectorAll('[data-mobile-bottom-sheet][data-tutorial-layer="custom-card"]'),
    ).map((element) => {
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      const panel = element.querySelector("[data-mobile-bottom-sheet-panel]");
      const panelStyle = panel ? getComputedStyle(panel) : null;
      const panelRect = panel?.getBoundingClientRect();
      const input = element.querySelector("#mobile-custom-term");
      const inputRect = input?.getBoundingClientRect();
      const inputHit = inputRect
        ? document.elementFromPoint(inputRect.x + inputRect.width / 2, inputRect.y + inputRect.height / 2)
        : null;
      return {
        ariaHidden: element.getAttribute("aria-hidden"),
        visibility: style.visibility,
        display: style.display,
        rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        panelVisibility: panelStyle?.visibility ?? null,
        panelRect: panelRect ? { x: panelRect.x, y: panelRect.y, width: panelRect.width, height: panelRect.height } : null,
        inputRect: inputRect ? { x: inputRect.x, y: inputRect.y, width: inputRect.width, height: inputRect.height } : null,
        inputHitTarget: inputHit instanceof HTMLElement ? `${inputHit.tagName.toLowerCase()}${inputHit.id ? `#${inputHit.id}` : ""}` : null,
      };
    }));
    const termInput = page.locator("#mobile-custom-term");
    const inputVisible = sheetOpened && await termInput.count() === 1;
    let inputTouchPoint = null;
    let typedTerm = "zxqvwo";
    let typedValue = null;
    let inputWasFocused = false;
    let inputValueMatched = false;
    let keyboardBackDismissed = false;
    let generateTouchPoint = null;
    let generationStatus = null;
    let jsResourcesBeforeGenerate = null;
    let jsResourcesAfterGenerate = null;
    let generationRequestMatched = false;
    let generatedPreviewVisible = false;
    let createTouchPoint = null;
    let customCreateStatus = null;
    let customCreateRequestObserved = false;
    let customCreateWaitError = null;
    let createTouchTrace = [];
    let createTouchHitTest = null;
    let createdSourceKey = null;
    let serverInventoryUpdated = false;
    let localInventoryUpdated = false;
    let closeTouchPoint = null;
    let sheetClosedByTouch = false;
    let closeTouchError = null;
    if (inputVisible) {
      const visualViewportHeightBeforeFocus = await page.evaluate(
        () => Math.round(window.visualViewport?.height ?? window.innerHeight),
      );
      const inputBox = await termInput.boundingBox();
      if (!inputBox) throw new Error("Custom-card term input has no visible Android touch bounds.");
      inputTouchPoint = await dispatchAndroidTouchTap(
        page,
        inputBox.x + inputBox.width / 2,
        inputBox.y + inputBox.height / 2,
      );
      const inputFocused = await page.waitForFunction(() => document.activeElement?.id === "mobile-custom-term",
        undefined, { timeout: 5_000 }).then(() => true).catch(() => false);
      inputWasFocused = inputFocused;
      const serial = process.env.FOXIESDECK_ANDROID_DEVICE_SERIAL ?? "emulator-5554";
      if (inputFocused) {
        await page.waitForTimeout(800);
        for (let index = 0; index < typedTerm.length; index += 1) {
          execFileSync("adb", ["-s", serial, "shell", "input", "text", typedTerm[index]], { windowsHide: true, stdio: "pipe" });
          const expectedPrefix = typedTerm.slice(0, index + 1);
          const prefixAccepted = await page.waitForFunction((expected) => document.querySelector("#mobile-custom-term")?.value === expected,
            expectedPrefix, { timeout: 2_000 }).then(() => true).catch(() => false);
          if (!prefixAccepted) break;
        }
        inputValueMatched = await page.waitForFunction((expected) => document.querySelector("#mobile-custom-term")?.value === expected,
          typedTerm, { timeout: 2_000 }).then(() => true).catch(() => false);
        execFileSync("adb", ["-s", serial, "shell", "input", "keyevent", "4"], { windowsHide: true, stdio: "pipe" });
        keyboardBackDismissed = await page.waitForFunction((baselineHeight) => (
          (window.visualViewport?.height ?? window.innerHeight) >= baselineHeight - 2
        ), visualViewportHeightBeforeFocus, { timeout: 5_000 }).then(() => true).catch(() => false);
      }
      typedValue = await termInput.inputValue();
      keyboardBackDismissed = keyboardBackDismissed
        && await customSheet.getAttribute("aria-hidden").then((value) => value === "false").catch(() => false);
      const generateButton = page.locator("#mobile-custom-term + button");
      await generateButton.waitFor({ state: "visible", timeout: 10_000 });
      await generateButton.waitFor({ state: "attached", timeout: 5_000 });
      const generateEnabled = inputFocused && inputValueMatched && keyboardBackDismissed && await generateButton.isEnabled();
      if (generateEnabled) {
        jsResourcesBeforeGenerate = await readLocalJavaScriptResources();
        const generateBox = await generateButton.boundingBox();
        if (!generateBox) throw new Error("Enabled card-generation button has no visible Android touch bounds.");
        const generateResponse = page.waitForResponse((response) => {
          const url = new URL(response.url());
          return url.origin === appOrigin
            && url.pathname.endsWith("/cards/generate")
            && response.request().method() === "POST";
        }, { timeout: 20_000 });
        generateTouchPoint = await dispatchAndroidTouchTap(
          page,
          generateBox.x + generateBox.width / 2,
          generateBox.y + generateBox.height / 2,
        );
        const response = await generateResponse;
        generationStatus = response.status();
        jsResourcesAfterGenerate = await readLocalJavaScriptResources();
        generationRequestMatched = customCardGenerationRequest?.term === typedTerm
          && customCardGenerationRequest?.targetLanguage === profile.preferredLanguageCode
          && customCardGenerationRequest?.direction === "learning-to-native";
        generatedPreviewVisible = await page.locator('[data-create-card-preview-state="enter"]').waitFor({ state: "visible", timeout: 10_000 })
          .then(() => true)
          .catch(() => false);
      }
    }
    const previewAddButton = page.locator('[data-create-card-preview-item="add"]');
    if (generatedPreviewVisible) {
      await page.waitForFunction(() => {
        const button = document.querySelector('[data-create-card-preview-item="add"]');
        return button instanceof HTMLButtonElement && !button.disabled;
      }, undefined, { timeout: 10_000 });
      await waitForStableVisibleTouchTarget(previewAddButton);
      const addBox = await previewAddButton.boundingBox();
      if (!addBox) throw new Error("Revealed generated-card preview has no visible add touch target.");
      createTouchHitTest = await previewAddButton.evaluate((element) => {
        window.__foxiesDeckCustomCardAddTrace = [];
        for (const type of ["pointerdown", "pointerup", "click"]) {
          element.addEventListener(type, () => window.__foxiesDeckCustomCardAddTrace.push(type), { capture: true });
        }
        const rect = element.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
        return {
          rect: rect.toJSON(),
          disabled: element instanceof HTMLButtonElement ? element.disabled : null,
          hitTag: hit?.tagName ?? null,
          hitIsAddButton: hit === element || Boolean(hit?.closest('[data-create-card-preview-item="add"]') === element),
        };
      });
      const createResponse = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.origin === appOrigin
          && url.pathname.endsWith("/custom-card")
          && response.request().method() === "POST";
      }, { timeout: 7_000 }).catch((error) => {
        customCreateWaitError = error instanceof Error ? error.message : String(error);
        return null;
      });
      createTouchPoint = await dispatchAndroidTouchTap(
        page,
        addBox.x + addBox.width / 2,
        addBox.y + addBox.height / 2,
      );
      const response = await createResponse;
      await page.waitForTimeout(250);
      createTouchTrace = await page.evaluate(() => window.__foxiesDeckCustomCardAddTrace ?? []);
      customCreateStatus = response?.status() ?? null;
      customCreateRequestObserved = Boolean(customCardCreationRequest);
      createdSourceKey = syntheticInventory.find((card) => card.cardId.startsWith(`custom:${userId}:`))?.cardId ?? null;
      serverInventoryUpdated = Boolean(createdSourceKey);
      if (createdSourceKey) {
        localInventoryUpdated = await page.waitForFunction((sourceKey) => {
          try {
            const persisted = JSON.parse(localStorage.getItem("foxiesdeck:v3") ?? "null");
            return Array.isArray(persisted?.state?.cards)
              && persisted.state.cards.some((card) => card.cardId === sourceKey && card.status === "active");
          } catch {
            return false;
          }
        }, createdSourceKey, { timeout: 10_000 }).then(() => true).catch(() => false);
      }
      await page.locator("[data-create-card-preview-state]").waitFor({ state: "hidden", timeout: 5_000 }).catch(() => undefined);
    }
    if (sheetOpened && await customSheet.getAttribute("aria-hidden").then((value) => value === "false").catch(() => false)) {
      const closeButton = customSheet.locator("button[data-mobile-back-close]").first();
      try {
        await waitForStableVisibleTouchTarget(closeButton);
        const closeBox = await closeButton.boundingBox();
        if (closeBox) {
          closeTouchPoint = await dispatchAndroidTouchTap(
            page,
            closeBox.x + closeBox.width / 2,
            closeBox.y + closeBox.height / 2,
          );
          sheetClosedByTouch = await customSheet.waitFor({ state: "hidden", timeout: 10_000 }).then(() => true).catch(() => false);
        }
      } catch (error) {
        closeTouchError = error instanceof Error ? error.message : String(error);
      }
    }
    await page.screenshot({ path: screenshotPath, fullPage: false });
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      classification: "isolated custom card generation/add with Android touches/keyboard and mocked API; synthetic inventory only",
      interactionMethod: "ADB InputManager taps, ADB text input, and Android Back key; DOM used only to locate controls and observe state",
      route: await page.evaluate(() => `${location.pathname}${location.search}`),
      landingVisible,
      authenticatedAccountMenuVisible,
      openTouchPoint,
      customCardOpenTouchTrace,
      sheetOpenElapsedMs,
      jsResourcesBeforeCustomSheet,
      jsResourcesAfterCustomSheet,
      jsResourcesBeforeGenerate,
      jsResourcesAfterGenerate,
      sheetOpened,
      sheetVisibleAfterDiagnosticWait,
      presentationTrace,
      sheetDomSnapshot,
      allBottomSheetSnapshot,
      inputVisible,
      inputTouchPoint,
      inputFocused: inputWasFocused,
      typedValue,
      inputValueMatched,
      keyboardBackDismissed,
      generateTouchPoint,
      generationStatus,
      generationRequest: customCardGenerationRequest ? {
        term: customCardGenerationRequest.term,
        targetLanguage: customCardGenerationRequest.targetLanguage,
        direction: customCardGenerationRequest.direction,
      } : null,
      generationRequestMatched,
      generatedPreviewVisible,
      createTouchPoint,
      createTouchTrace,
      createTouchHitTest,
      customCreateWaitError,
      customCreateStatus,
      customCreateRequestObserved,
      createdSourceKey,
      serverInventoryUpdated,
      localInventoryUpdated,
      closeTouchPoint,
      closeTouchError,
      sheetClosedByTouch,
      pageErrors,
      apiPaths,
      apiResponses: apiResponses.filter((response) => response.path.endsWith("/custom-card") || response.path.endsWith("/cards/generate")),
      failedRequests,
      screenshotPath: path.relative(root, screenshotPath),
      pass: landingVisible && (skipAccountMenuSetup || authenticatedAccountMenuVisible) && sheetOpened && inputVisible
        && inputValueMatched && typedValue === typedTerm && keyboardBackDismissed && Boolean(generateTouchPoint)
        && generationStatus === 200 && generationRequestMatched && generatedPreviewVisible && Boolean(createTouchPoint)
        && customCreateStatus === 200 && customCreateRequestObserved && serverInventoryUpdated && localInventoryUpdated
        && sheetClosedByTouch && pageErrors.length === 0,
    };
  } else if (requestedSurfaceTest === "card-group-open-diagnostic") {
    const groupsTrigger = page.locator('[data-tutorial-target="landing-card-groups"]');
    await groupsTrigger.waitFor({ state: "visible", timeout: 20_000 });
    const resourceBaselineBeforeGroupTap = await page.evaluate(() =>
      performance.getEntriesByType("resource").map((entry) => entry.name));
    let cpuProfileSession = null;
    let cpuProfileSummary = null;
    let cpuProfileError = null;
    if (process.env.FOXIESDECK_ANDROID_CARD_GROUP_CPU_PROFILE === "1") {
      try {
        cpuProfileSession = await testContext.newCDPSession(page);
        await cpuProfileSession.send("Profiler.enable");
        await cpuProfileSession.send("Profiler.setSamplingInterval", { interval: 1_000 });
        await cpuProfileSession.send("Profiler.start");
      } catch (error) {
        cpuProfileError = error instanceof Error ? error.message : String(error);
        await cpuProfileSession?.detach().catch(() => undefined);
        cpuProfileSession = null;
      }
    }
    await groupsTrigger.evaluate((element) => {
      const diagnosticStartedAt = performance.now();
      const sheetSelector = '[data-mobile-bottom-sheet][data-tutorial-layer="card-groups"]';
      const mutations = [];
      const longTasks = [];
      let lastSheetSignature = null;
      window.__foxiesDeckGroupOpenDiagnostic = { diagnosticStartedAt, mutations, longTasks };
      window.__foxiesDeckGroupOpenTouchTrace = [];
      window.__foxiesDeckGroupSheetTransitionTrace = [];
      const captureSheetState = (source) => {
        const sheet = document.querySelector(sheetSelector);
        const panel = sheet?.querySelector("[data-mobile-bottom-sheet-panel]");
        const style = panel ? getComputedStyle(panel) : null;
        const rect = panel?.getBoundingClientRect();
        const state = {
          source,
          elapsedMs: Math.round(performance.now() - diagnosticStartedAt),
          sheetPresent: Boolean(sheet),
          ariaHidden: sheet?.getAttribute("aria-hidden") ?? null,
          rootVisibility: sheet ? getComputedStyle(sheet).visibility : null,
          panelVisibility: style?.visibility ?? null,
          inlineTransform: panel?.getAttribute("style") ?? null,
          computedTransform: style?.transform ?? null,
          panelRect: rect ? { y: rect.y, height: rect.height, bottom: rect.bottom } : null,
        };
        const signature = JSON.stringify(state);
        if (signature !== lastSheetSignature) {
          lastSheetSignature = signature;
          mutations.push(state);
        }
      };
      captureSheetState("before_touch");
      if (typeof PerformanceObserver !== "undefined") {
        try {
          const observer = new PerformanceObserver((entries) => {
            for (const entry of entries.getEntries()) {
              longTasks.push({
                elapsedMs: Math.round(entry.startTime - diagnosticStartedAt),
                durationMs: Math.round(entry.duration),
                name: entry.name,
                attribution: entry.attribution?.slice(0, 3).map((item) => ({
                  containerType: item.containerType,
                  containerName: item.containerName,
                  containerId: item.containerId,
                  containerSrc: item.containerSrc,
                })) ?? [],
              });
            }
          });
          observer.observe({ type: "longtask", buffered: true });
          window.__foxiesDeckGroupOpenDiagnostic.longTaskObserver = observer;
        } catch {}
      }
      const stateObserver = new MutationObserver((records) => {
        const sheet = document.querySelector(sheetSelector);
        const panel = sheet?.querySelector("[data-mobile-bottom-sheet-panel]");
        if (records.some((record) => record.target === sheet || record.target === panel
          || [...record.addedNodes, ...record.removedNodes].some((node) => node instanceof Element
            && (node.matches(sheetSelector) || node.querySelector(sheetSelector))))) {
          captureSheetState("dom_mutation");
        }
      });
      stateObserver.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["aria-hidden", "style", "class"],
      });
      window.__foxiesDeckGroupOpenDiagnostic.stateObserver = stateObserver;
      for (const type of ["pointerdown", "pointerup", "click"]) {
        element.addEventListener(type, (event) => window.__foxiesDeckGroupOpenTouchTrace.push({
          type,
          trusted: event.isTrusted,
          pointerType: event instanceof PointerEvent ? event.pointerType : null,
          elapsedMs: Math.round(performance.now() - diagnosticStartedAt),
        }), { capture: true });
      }

      const observedPanels = new WeakSet();
      const observePanel = () => {
        const sheet = document.querySelector(sheetSelector);
        const panel = sheet?.querySelector("[data-mobile-bottom-sheet-panel]");
        if (!panel || observedPanels.has(panel)) return;
        observedPanels.add(panel);
        for (const type of ["transitionrun", "transitionstart", "transitionend", "transitioncancel"]) {
          panel.addEventListener(type, (event) => window.__foxiesDeckGroupSheetTransitionTrace.push({
            type,
            propertyName: event.propertyName,
            elapsedMs: Math.round(performance.now() - diagnosticStartedAt),
            trusted: event.isTrusted,
          }));
        }
      };
      const observer = new MutationObserver(observePanel);
      observer.observe(document.documentElement, { childList: true, subtree: true });
      window.__foxiesDeckGroupSheetObserver = observer;
      observePanel();
    });

    const triggerBox = await groupsTrigger.boundingBox();
    if (!triggerBox) throw new Error("Card-groups trigger has no visible Android touch target.");
    const openTouchPoint = await dispatchAndroidTouchTap(
      page,
      triggerBox.x + triggerBox.width / 2,
      triggerBox.y + triggerBox.height / 2,
    );
    const transitionTrace = await page.evaluate(async (resourceBaseline) => {
      const selector = '[data-mobile-bottom-sheet][data-tutorial-layer="card-groups"]';
      const sampleAtMs = [0, 25, 50, 100, 160, 250, 360, 500, 750, 1_000, 1_500, 2_500, 5_000, 7_500, 10_000, 12_000];
      const startedAt = performance.now();
      const samples = [];
      const snapshot = (scheduledAtMs) => {
        const sheet = document.querySelector(selector);
        const panel = sheet?.querySelector("[data-mobile-bottom-sheet-panel]");
        const rect = panel?.getBoundingClientRect();
        const style = panel ? getComputedStyle(panel) : null;
        return {
          scheduledAtMs,
          elapsedMs: Math.round(performance.now() - startedAt),
          visibilityState: document.visibilityState,
          hasFocus: document.hasFocus(),
          sheetPresent: Boolean(sheet),
          ariaHidden: sheet?.getAttribute("aria-hidden") ?? null,
          rootVisibility: sheet ? getComputedStyle(sheet).visibility : null,
          rootOpacity: sheet ? getComputedStyle(sheet).opacity : null,
          panelRect: rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height, bottom: rect.bottom } : null,
          panelVisibility: style?.visibility ?? null,
          panelOpacity: style?.opacity ?? null,
          inlineTransform: panel?.getAttribute("style") ?? null,
          computedTransform: style?.transform ?? null,
          transitionDuration: style?.transitionDuration ?? null,
          animations: panel?.getAnimations().map((animation) => ({
            playState: animation.playState,
            currentTime: animation.currentTime,
            transitionProperty: "transitionProperty" in animation ? animation.transitionProperty : null,
          })) ?? [],
        };
      };

      for (const scheduledAtMs of sampleAtMs) {
        const remainingMs = scheduledAtMs - (performance.now() - startedAt);
        if (remainingMs > 0) await new Promise((resolve) => window.setTimeout(resolve, remainingMs));
        samples.push(snapshot(scheduledAtMs));
      }

      window.__foxiesDeckGroupSheetObserver?.disconnect();
      window.__foxiesDeckGroupOpenDiagnostic?.stateObserver?.disconnect();
      window.__foxiesDeckGroupOpenDiagnostic?.longTaskObserver?.disconnect();
      return {
        diagnosticStartedAt: window.__foxiesDeckGroupOpenDiagnostic?.diagnosticStartedAt ?? null,
        trustedClickElapsedMs: (window.__foxiesDeckGroupOpenTouchTrace ?? [])
          .find((event) => event.type === "click" && event.trusted)?.elapsedMs ?? null,
        viewport: { width: innerWidth, height: innerHeight, devicePixelRatio },
        triggerEvents: window.__foxiesDeckGroupOpenTouchTrace ?? [],
        transitionEvents: window.__foxiesDeckGroupSheetTransitionTrace ?? [],
        mutationEvents: window.__foxiesDeckGroupOpenDiagnostic?.mutations ?? [],
        longTasks: window.__foxiesDeckGroupOpenDiagnostic?.longTasks ?? [],
        relevantResources: performance.getEntriesByType("resource")
          .filter((entry) => /mobile-card-group-sheet-|card-group-(?:queries|definitions|catalog)-|quiz-pool-preparation-|\/cards-[^/]+\.js/u.test(entry.name))
          .map((entry) => ({
            name: new URL(entry.name).pathname,
            requestedAfterTap: !resourceBaseline.includes(entry.name),
            startTimeMs: Math.round(entry.startTime),
            startAfterDiagnosticMs: Math.round(entry.startTime - (window.__foxiesDeckGroupOpenDiagnostic?.diagnosticStartedAt ?? entry.startTime)),
            startAfterTrustedClickMs: (() => {
              const diagnostic = window.__foxiesDeckGroupOpenDiagnostic;
              const click = (window.__foxiesDeckGroupOpenTouchTrace ?? [])
                .find((event) => event.type === "click" && event.trusted);
              return diagnostic && click ? Math.round(entry.startTime - diagnostic.diagnosticStartedAt - click.elapsedMs) : null;
            })(),
            durationMs: Math.round(entry.duration),
            transferSize: entry.transferSize,
            encodedBodySize: entry.encodedBodySize,
            decodedBodySize: entry.decodedBodySize,
            initiatorType: entry.initiatorType,
          })),
        samples,
      };
    }, resourceBaselineBeforeGroupTap);
    if (cpuProfileSession) {
      try {
        const { profile } = await cpuProfileSession.send("Profiler.stop");
        cpuProfileSummary = summarizeCpuProfile(profile);
      } catch (error) {
        cpuProfileError = error instanceof Error ? error.message : String(error);
      }
      await cpuProfileSession.send("Profiler.disable").catch(() => undefined);
      await cpuProfileSession.detach().catch(() => undefined);
    }
    await page.screenshot({ path: screenshotPath, fullPage: false });
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      classification: "diagnostic-only trusted Card Groups sheet opening; no add action, live persistence, or acceptance promotion",
      interactionMethod: "single ADB shell input tap through Android InputManager; DOM used only to locate and observe the trigger and sheet",
      route: await page.evaluate(() => `${location.pathname}${location.search}`),
      landingVisible,
      authenticatedAccountMenuVisible,
      openTouchPoint,
      transitionTrace,
      cpuProfileSummary,
      cpuProfileError,
      pageErrors,
      screenshotPath: path.relative(root, screenshotPath),
      diagnosticCaptured: transitionTrace.triggerEvents.some((event) => event.type === "click" && event.trusted)
        && transitionTrace.samples.some((sample) => sample.sheetPresent),
      pass: false,
      passReason: "This trace diagnoses opening timing only; Card Groups remains unaccepted until its full behavior and visual criteria pass.",
    };
  } else if (requestedSurfaceTest === "card-group-add-touch") {
    const groupsTrigger = page.locator('[data-tutorial-target="landing-card-groups"]');
    await groupsTrigger.waitFor({ state: "visible", timeout: 20_000 });
    await groupsTrigger.evaluate((element) => {
      window.__foxiesDeckGroupOpenTouchTrace = [];
      for (const type of ["pointerdown", "pointerup", "click"]) {
        element.addEventListener(type, (event) => window.__foxiesDeckGroupOpenTouchTrace.push({
          type,
          trusted: event.isTrusted,
          targetTag: event.target instanceof Element ? event.target.tagName : null,
        }), { capture: true });
      }
    });
    const triggerBox = await groupsTrigger.boundingBox();
    if (!triggerBox) throw new Error("Card-groups trigger has no visible Android touch target.");
    const openStartedAt = Date.now();
    const openTouchPoint = await dispatchAndroidTouchTap(
      page,
      triggerBox.x + triggerBox.width / 2,
      triggerBox.y + triggerBox.height / 2,
    );
    const groupsSheet = page.locator('[data-mobile-bottom-sheet][data-tutorial-layer="card-groups"]');
    const sheetOpened = await groupsSheet.waitFor({ state: "visible", timeout: 10_000 }).then(() => true).catch(() => false);
    const sheetOpenElapsedMs = Date.now() - openStartedAt;
    const groupOpenDiagnostics = await page.evaluate(() => ({
      triggerTrace: window.__foxiesDeckGroupOpenTouchTrace ?? [],
      matchingLayers: Array.from(document.querySelectorAll('[data-mobile-bottom-sheet]')).map((element) => {
        const panel = element.querySelector("[data-mobile-bottom-sheet-panel]");
        const rect = (node) => {
          if (!node) return null;
          const box = node.getBoundingClientRect();
          const style = getComputedStyle(node);
          return {
            x: box.x,
            y: box.y,
            width: box.width,
            height: box.height,
            display: style.display,
            visibility: style.visibility,
            opacity: style.opacity,
            pointerEvents: style.pointerEvents,
          };
        };
        return {
          tutorialLayer: element.getAttribute("data-tutorial-layer"),
          presentation: element.getAttribute("data-mobile-presentation"),
          ariaHidden: element.getAttribute("aria-hidden"),
          ariaLabel: element.getAttribute("aria-label"),
          root: rect(element),
          panel: rect(panel),
        };
      }),
    }));
    const firstGroup = groupsSheet.locator("article").first();
    const expandButton = firstGroup.locator("button[aria-expanded]").first();
    const groupVisible = sheetOpened && await firstGroup.waitFor({ state: "visible", timeout: 10_000 }).then(() => true).catch(() => false);
    let groupExpanded = false;
    let expandTouchPoint = null;
    let addCardTouchPoint = null;
    let addCardButtonHitTest = null;
    let batchResponseStatus = null;
    let batchMutationObserved = false;
    let localCardPersisted = false;
    let addedSourceKey = null;
    let closeTouchPoint = null;
    let sheetClosedByTouch = false;
    if (groupVisible) {
      const expandedBefore = await expandButton.getAttribute("aria-expanded") === "true";
      if (!expandedBefore) {
        const expandBox = await expandButton.boundingBox();
        if (!expandBox) throw new Error("First card group has no visible Android expand button.");
        expandTouchPoint = await dispatchAndroidTouchTap(
          page,
          expandBox.x + expandBox.width / 2,
          expandBox.y + expandBox.height / 2,
        );
        groupExpanded = await page.waitForFunction(() => document.querySelector('[data-tutorial-layer="card-groups"] article button[aria-expanded="true"]') !== null,
          undefined, { timeout: 10_000 }).then(() => true).catch(() => false);
      } else {
        groupExpanded = true;
      }
      const addCardButton = firstGroup.locator('button[aria-label$="Add to cards"]').first();
      const addButtonVisible = groupExpanded && await addCardButton.waitFor({ state: "visible", timeout: 10_000 }).then(() => true).catch(() => false);
      if (addButtonVisible) {
        addCardButtonHitTest = await addCardButton.evaluate((element) => {
          const rect = element.getBoundingClientRect();
          const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
          window.__foxiesDeckGroupAddTouchTrace = [];
          for (const type of ["pointerdown", "pointerup", "click"]) {
            element.addEventListener(type, () => window.__foxiesDeckGroupAddTouchTrace.push(type), { capture: true });
          }
          return {
            rect: rect.toJSON(),
            hitTag: hit?.tagName ?? null,
            hitIsAddButton: hit === element || Boolean(hit?.closest('button[aria-label$="Add to cards"]') === element),
          };
        });
        const addResponse = page.waitForResponse((response) => {
          const url = new URL(response.url());
          return url.origin === appOrigin
            && url.pathname === "/api/mobile/v1/mutate"
            && response.request().method() === "POST";
        }, { timeout: 20_000 });
        const addBox = await addCardButton.boundingBox();
        if (!addBox) throw new Error("Expanded group card has no touch bounds.");
        addCardTouchPoint = await dispatchAndroidTouchTap(
          page,
          addBox.x + addBox.width / 2,
          addBox.y + addBox.height / 2,
        );
        const response = await addResponse;
        batchResponseStatus = response.status();
        const request = response.request().postDataJSON();
        addedSourceKey = Array.isArray(request.sourceKeys) ? request.sourceKeys[0] ?? null : null;
        const addTrace = await page.evaluate(() => window.__foxiesDeckGroupAddTouchTrace ?? []);
        batchMutationObserved = request.operation === "add_cards"
          && inventoryBatchMutation?.operation === "add_cards"
          && Array.isArray(inventoryBatchMutation.sourceKeys)
          && inventoryBatchMutation.sourceKeys.length === 1
          && typeof addedSourceKey === "string"
          && addTrace.includes("pointerdown")
          && addTrace.includes("pointerup")
          && addTrace.includes("click");
        if (batchMutationObserved) {
          localCardPersisted = await page.waitForFunction((sourceKey) => {
            try {
              const persisted = JSON.parse(localStorage.getItem("foxiesdeck:v3") ?? "null");
              return Array.isArray(persisted?.state?.cards)
                && persisted.state.cards.some((card) => card.cardId === sourceKey && card.status === "active");
            } catch {
              return false;
            }
          }, addedSourceKey, { timeout: 10_000 }).then(() => true).catch(() => false);
        }
      }
    }
    const closeButton = groupsSheet.locator("button[data-mobile-back-close]").first();
    if (sheetOpened && await closeButton.isVisible().catch(() => false)) {
      await waitForStableVisibleTouchTarget(closeButton);
      const closeBox = await closeButton.boundingBox();
      if (closeBox) {
        closeTouchPoint = await dispatchAndroidTouchTap(
          page,
          closeBox.x + closeBox.width / 2,
          closeBox.y + closeBox.height / 2,
        );
        sheetClosedByTouch = await groupsSheet.waitFor({ state: "hidden", timeout: 10_000 }).then(() => true).catch(() => false);
      }
    }
    await page.screenshot({ path: screenshotPath, fullPage: false });
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      classification: "isolated card group expand and single-card batch-add with synthetic user and mocked API; no live persistence or visual parity",
      interactionMethod: "adb shell input tap through Android InputManager; DOM used only to locate controls and observe state",
      route: await page.evaluate(() => `${location.pathname}${location.search}`),
      landingVisible,
      authenticatedAccountMenuVisible,
      openTouchPoint,
      sheetOpenElapsedMs,
      groupOpenDiagnostics,
      sheetOpened,
      groupVisible,
      expandTouchPoint,
      groupExpanded,
      addCardButtonHitTest,
      addCardTouchPoint,
      batchResponseStatus,
      batchMutationObserved,
      addedSourceKey,
      localCardPersisted,
      closeTouchPoint,
      sheetClosedByTouch,
      pageErrors,
      screenshotPath: path.relative(root, screenshotPath),
      pass: landingVisible && authenticatedAccountMenuVisible && sheetOpened && groupVisible && groupExpanded
        && batchResponseStatus === 200 && batchMutationObserved && localCardPersisted
        && sheetClosedByTouch && pageErrors.length === 0,
    };
  } else if (requestedSurfaceTest === "card-podium-touch") {
    const groupsTrigger = page.locator('[data-tutorial-target="landing-card-groups"]');
    await groupsTrigger.waitFor({ state: "visible", timeout: 20_000 });
    const groupsTriggerBox = await groupsTrigger.boundingBox();
    if (!groupsTriggerBox) throw new Error("Card-groups trigger has no visible Android touch target.");
    const groupsOpenTouchPoint = await dispatchAndroidTouchTap(
      page,
      groupsTriggerBox.x + groupsTriggerBox.width / 2,
      groupsTriggerBox.y + groupsTriggerBox.height / 2,
    );
    const groupsSheet = page.locator('[data-mobile-bottom-sheet][data-tutorial-layer="card-groups"]');
    const groupsSheetOpened = await groupsSheet.waitFor({ state: "visible", timeout: 10_000 }).then(() => true).catch(() => false);
    const firstGroup = groupsSheet.locator("article").first();
    let groupExpanded = false;
    let groupAddTouchPoint = null;
    let groupCardSourceKey = null;
    let groupAddStatus = null;
    let groupCardPersisted = false;
    let groupsSheetClosed = false;
    if (groupsSheetOpened) {
      const expandButton = firstGroup.locator("button[aria-expanded]").first();
      const expandedBefore = await expandButton.getAttribute("aria-expanded") === "true";
      if (!expandedBefore) {
        const expandBox = await expandButton.boundingBox();
        if (!expandBox) throw new Error("Card group has no visible Android expand target.");
        await dispatchAndroidTouchTap(page, expandBox.x + expandBox.width / 2, expandBox.y + expandBox.height / 2);
        groupExpanded = await page.waitForFunction(() => document.querySelector('[data-tutorial-layer="card-groups"] article button[aria-expanded="true"]') !== null,
          undefined, { timeout: 10_000 }).then(() => true).catch(() => false);
      } else {
        groupExpanded = true;
      }
      const addButton = firstGroup.locator('button[aria-label$="Add to cards"]').first();
      if (groupExpanded && await addButton.waitFor({ state: "visible", timeout: 10_000 }).then(() => true).catch(() => false)) {
        const addBox = await addButton.boundingBox();
        if (!addBox) throw new Error("Expanded card group has no add-card touch bounds.");
        const addResponse = page.waitForResponse((response) => {
          const url = new URL(response.url());
          return url.origin === appOrigin && url.pathname === "/api/mobile/v1/mutate"
            && response.request().method() === "POST";
        }, { timeout: 15_000 });
        groupAddTouchPoint = await dispatchAndroidTouchTap(page, addBox.x + addBox.width / 2, addBox.y + addBox.height / 2);
        const response = await addResponse;
        groupAddStatus = response.status();
        const mutation = response.request().postDataJSON();
        groupCardSourceKey = mutation.sourceKeys?.[0] ?? null;
        groupCardPersisted = mutation.operation === "add_cards" && typeof groupCardSourceKey === "string"
          && await page.waitForFunction((sourceKey) => {
            try {
              const persisted = JSON.parse(localStorage.getItem("foxiesdeck:v3") ?? "null");
              return Array.isArray(persisted?.state?.cards)
                && persisted.state.cards.some((card) => card.cardId === sourceKey && card.status === "active");
            } catch {
              return false;
            }
          }, groupCardSourceKey, { timeout: 10_000 }).then(() => true).catch(() => false);
      }
      const groupsClose = groupsSheet.locator("button[data-mobile-back-close]").first();
      if (await groupsClose.isVisible().catch(() => false)) {
        await waitForStableVisibleTouchTarget(groupsClose);
        const closeBox = await groupsClose.boundingBox();
        if (closeBox) {
          await dispatchAndroidTouchTap(page, closeBox.x + closeBox.width / 2, closeBox.y + closeBox.height / 2);
          groupsSheetClosed = await groupsSheet.waitFor({ state: "hidden", timeout: 10_000 }).then(() => true).catch(() => false);
        }
      }
    }

    const cardCenterToggle = page.locator('[data-tutorial-target="landing-card-center"]');
    const cardCenterReady = groupCardPersisted && await cardCenterToggle.waitFor({ state: "visible", timeout: 10_000 }).then(() => true).catch(() => false);
    let cardCenterOpened = false;
    let ownedCardTouchPoint = null;
    let ownedCardPointerTrace = [];
    let podiumOpened = false;
    let podiumSettled = false;
    let podiumCardLabel = null;
    let podiumOpenScreenshotPath = null;
    let podiumClosedByTouch = false;
    let podiumCloseTouchPoint = null;
    if (cardCenterReady && groupsSheetClosed) {
      const toggleBox = await cardCenterToggle.boundingBox();
      if (!toggleBox) throw new Error("Landing card-center toggle has no visible Android touch bounds.");
      await dispatchAndroidTouchTap(page, toggleBox.x + Math.min(64, toggleBox.width / 2), toggleBox.y + toggleBox.height / 2);
      cardCenterOpened = await page.locator("[data-mobile-card-filters]").waitFor({ state: "visible", timeout: 10_000 }).then(() => true).catch(() => false)
        && await cardCenterToggle.getAttribute("aria-expanded") === "true";
      const ownedCard = page.locator("[data-mobile-vocabulary-card]").first();
      if (cardCenterOpened) {
        await ownedCard.waitFor({ state: "visible", timeout: 10_000 });
        await ownedCard.scrollIntoViewIfNeeded();
        await ownedCard.evaluate((element) => {
          window.__foxiesDeckPodiumTouchTrace = [];
          for (const type of ["pointerdown", "pointerup", "click"]) {
            element.addEventListener(type, () => window.__foxiesDeckPodiumTouchTrace.push(type));
          }
        });
        const ownedCardBox = await ownedCard.boundingBox();
        if (!ownedCardBox) throw new Error("Owned inventory card has no visible Android touch bounds.");
        ownedCardTouchPoint = await dispatchAndroidTouchTap(
          page,
          ownedCardBox.x + ownedCardBox.width / 2,
          ownedCardBox.y + ownedCardBox.height / 2,
        );
        const podium = page.locator("[data-mobile-card-podium-overlay]");
        podiumOpened = await podium.waitFor({ state: "visible", timeout: 15_000 }).then(() => true).catch(() => false);
        if (podiumOpened) {
          ownedCardPointerTrace = await page.evaluate(() => window.__foxiesDeckPodiumTouchTrace ?? []);
          podiumCardLabel = await podium.locator('[data-rank-details-position]').textContent().catch(() => null);
          podiumSettled = await page.waitForFunction(() => {
            const overlay = document.querySelector("[data-mobile-card-podium-overlay]");
            return overlay?.getAttribute("data-rank-details-phase") === "open"
              && overlay.querySelector('[data-card-status-badge-visible="true"]') !== null;
          }, undefined, { timeout: 15_000 }).then(() => true).catch(() => false);
          podiumOpenScreenshotPath = path.join(path.dirname(screenshotPath), `${path.basename(screenshotPath, path.extname(screenshotPath))}-open.png`);
          await page.screenshot({ path: podiumOpenScreenshotPath, fullPage: false });
          const closeButton = podium.locator("button[data-mobile-back-close]").first();
          await waitForStableVisibleTouchTarget(closeButton);
          const closeBox = await closeButton.boundingBox();
          if (closeBox) {
            podiumCloseTouchPoint = await dispatchAndroidTouchTap(page, closeBox.x + closeBox.width / 2, closeBox.y + closeBox.height / 2);
            podiumClosedByTouch = await podium.waitFor({ state: "hidden", timeout: 10_000 }).then(() => true).catch(() => false);
          }
        }
      }
    }
    await page.screenshot({ path: screenshotPath, fullPage: false });
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      classification: "isolated owned-card podium open/close with actual ADB touches; synthetic inventory and mocked batch API",
      interactionMethod: "ADB InputManager taps; DOM used only to locate controls and observe state",
      route: await page.evaluate(() => `${location.pathname}${location.search}`),
      landingVisible,
      authenticatedAccountMenuVisible,
      groupsOpenTouchPoint,
      groupsSheetOpened,
      groupExpanded,
      groupAddTouchPoint,
      groupAddStatus,
      groupCardSourceKey,
      groupCardPersisted,
      groupsSheetClosed,
      cardCenterOpened,
      ownedCardTouchPoint,
      ownedCardPointerTrace,
      podiumOpened,
      podiumSettled,
      podiumCardLabel,
      podiumOpenScreenshotPath: podiumOpenScreenshotPath ? path.relative(root, podiumOpenScreenshotPath) : null,
      podiumCloseTouchPoint,
      podiumClosedByTouch,
      pageErrors,
      screenshotPath: path.relative(root, screenshotPath),
      pass: landingVisible && authenticatedAccountMenuVisible && groupsSheetOpened && groupExpanded
        && groupAddStatus === 200 && groupCardPersisted && groupsSheetClosed && cardCenterOpened
        && ownedCardPointerTrace.includes("pointerdown") && ownedCardPointerTrace.includes("pointerup")
        && ownedCardPointerTrace.includes("click") && podiumOpened && podiumSettled
        && podiumClosedByTouch && pageErrors.length === 0,
    };
  } else if (requestedSurfaceTest === "card-center-touch") {
    const cardCenterToggle = page.locator('[data-tutorial-target="landing-card-center"]');
    await cardCenterToggle.waitFor({ state: "visible", timeout: 20_000 });
    const initiallyExpanded = await cardCenterToggle.getAttribute("aria-expanded") === "true";
    if (initiallyExpanded) {
      const initialBox = await cardCenterToggle.boundingBox();
      if (!initialBox) throw new Error("Card-center toggle has no visible Android touch target.");
      await dispatchAndroidTouchTap(page, initialBox.x + Math.min(64, initialBox.width / 2), initialBox.y + initialBox.height / 2);
      await page.locator("[data-mobile-card-filters]").waitFor({ state: "hidden", timeout: 10_000 });
    }
    const openBox = await cardCenterToggle.boundingBox();
    if (!openBox) throw new Error("Card-center toggle has no visible Android touch target.");
    const openTouchPoint = await dispatchAndroidTouchTap(page, openBox.x + Math.min(64, openBox.width / 2), openBox.y + openBox.height / 2);
    const cardFilters = page.locator("[data-mobile-card-filters]");
    const opened = await cardFilters.waitFor({ state: "visible", timeout: 10_000 })
      .then(() => true)
      .catch(() => false);
    const expandedAfterOpen = await cardCenterToggle.getAttribute("aria-expanded") === "true";
    let closeTouchPoint = null;
    let closed = false;
    if (opened) {
      const closeBox = await cardCenterToggle.boundingBox();
      if (closeBox) {
        closeTouchPoint = await dispatchAndroidTouchTap(page, closeBox.x + Math.min(64, closeBox.width / 2), closeBox.y + closeBox.height / 2);
        closed = await cardFilters.waitFor({ state: "hidden", timeout: 10_000 })
          .then(() => true)
          .catch(() => false);
      }
    }
    const expandedAfterClose = await cardCenterToggle.getAttribute("aria-expanded") === "true";
    await page.screenshot({ path: screenshotPath, fullPage: false });
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      interactionMethod: "adb shell input tap through Android InputManager; automated touch injection on the configured device, not a manual finger tap",
      route: await page.evaluate(() => `${location.pathname}${location.search}`),
      viewport: await page.evaluate(() => ({ width: innerWidth, height: innerHeight, devicePixelRatio })),
      landingVisible,
      authenticatedAccountMenuVisible,
      initiallyExpanded,
      openTouchPoint,
      cardCenterOpened: opened,
      expandedAfterOpen,
      closeTouchPoint,
      cardCenterClosedByTouch: closed,
      expandedAfterClose,
      pageErrors,
      screenshotPath: path.relative(root, screenshotPath),
      pass: landingVisible && initiallyExpanded === false && opened && expandedAfterOpen && closed && !expandedAfterClose && pageErrors.length === 0,
    };
  } else if (requestedSurfaceTest === "landing-overlays-touch") {
    const cases = [
      { name: "gem-details", trigger: "[data-mobile-gem-counters] > button", overlay: "[data-mobile-gem-details]" },
      { name: "medal-details", trigger: "[data-mobile-gem-counters] > button:nth-of-type(4)", overlay: "[data-mobile-medal-details]" },
      { name: "rank-details", trigger: "[data-rank-icon-button]", overlay: '[data-rank-details-overlay]:not([aria-hidden="true"])' },
      { name: "daily-streak", trigger: "[data-mobile-day-streak-action]", overlay: "[data-mobile-day-streak-menu]" },
    ];
    const surfaceResults = [];
    for (const surface of cases) {
      const result = { name: surface.name, opened: false, closeTouchDispatched: false, closedByTouch: false, error: null };
      try {
        const trigger = page.locator(surface.trigger).first();
        await trigger.waitFor({ state: "visible", timeout: 15_000 });
        await waitForStableVisibleTouchTarget(trigger);
        const triggerBox = await trigger.boundingBox();
        if (!triggerBox) throw new Error(`${surface.name}: trigger has no Android touch bounds.`);
        const triggerProbeName = `${surface.name}-trigger`;
        await armAndroidTouchProbe(page, trigger, triggerProbeName);
        result.openTouchPoint = await dispatchAndroidTouchTap(
          page,
          triggerBox.x + triggerBox.width / 2,
          triggerBox.y + triggerBox.height / 2,
        );
        const overlay = page.locator(surface.overlay);
        result.opened = await overlay.waitFor({ state: "visible", timeout: 10_000 })
          .then(() => true)
          .catch(() => false);
        result.triggerTrustedTouchTypes = await page.evaluate((name) =>
          (window.__foxiesDeckAndroidTouchProbes?.[name] ?? [])
            .filter((event) => event.trusted)
            .map((event) => event.type),
        triggerProbeName);
        if (result.opened) {
          const closeButton = overlay.locator("button[data-mobile-back-close]").first();
          await closeButton.waitFor({ state: "visible", timeout: 10_000 });
          await waitForStableVisibleTouchTarget(closeButton);
          const closeBox = await closeButton.boundingBox();
          if (!closeBox) throw new Error(`${surface.name}: close action has no Android touch bounds.`);
          const closeProbeName = `${surface.name}-close`;
          await armAndroidTouchProbe(page, closeButton, closeProbeName);
          result.closeTouchPoint = await dispatchAndroidTouchTap(
            page,
            closeBox.x + closeBox.width / 2,
            closeBox.y + closeBox.height / 2,
          );
          result.closeTouchDispatched = true;
          result.closedByTouch = await overlay.waitFor({ state: "hidden", timeout: 10_000 })
            .then(() => true)
            .catch(() => false);
          result.closeTrustedTouchTypes = await page.evaluate((name) =>
            (window.__foxiesDeckAndroidTouchProbes?.[name] ?? [])
              .filter((event) => event.trusted)
              .map((event) => event.type),
          closeProbeName);
        }
      } catch (error) {
        result.error = error instanceof Error ? error.message : String(error);
      }
      const hasTrustedTouchSequence = (types) => ["pointerdown", "pointerup", "click"]
        .every((type) => types?.includes(type));
      result.passed = result.opened && result.closeTouchDispatched && result.closedByTouch
        && hasTrustedTouchSequence(result.triggerTrustedTouchTypes)
        && hasTrustedTouchSequence(result.closeTrustedTouchTypes)
        && !result.error;
      surfaceResults.push(result);
      if (!result.closedByTouch) {
        // Keyboard dismissal is recovery only; it never contributes to touch acceptance.
        await page.keyboard.press("Escape").catch(() => undefined);
        await page.waitForTimeout(500);
      }
    }
    await page.screenshot({ path: screenshotPath, fullPage: false });
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      interactionMethod: "adb shell input tap through Android InputManager; automated touch injection on the configured device, not a manual finger tap",
      route: await page.evaluate(() => `${location.pathname}${location.search}`),
      viewport: await page.evaluate(() => ({ width: innerWidth, height: innerHeight, devicePixelRatio })),
      landingVisible,
      authenticatedAccountMenuVisible,
      surfaceResults,
      pageErrors,
      screenshotPath: path.relative(root, screenshotPath),
      pass: landingVisible && surfaceResults.every((surface) => surface.passed) && pageErrors.length === 0,
    };
  } else if (requestedSurfaceTest === "offline-note-close-protection-touch") {
    const overlay = page.locator("[data-offline-note-conversion-overlay]");
    const overlayReady = await page.waitForFunction(() => {
      const element = document.querySelector("[data-offline-note-conversion-overlay]");
      return element?.getAttribute("data-state") === "open"
        && Number(element.getAttribute("data-offline-note-count")) > 0
        && element.getAttribute("data-offline-conversion-state") !== "processing";
    }, undefined, { timeout: 45_000 }).then(() => true).catch(() => false);
    const noteCountBefore = Number(await overlay.getAttribute("data-offline-note-count").catch(() => "0"));
    await page.evaluate(() => {
      window.__foxiesDeckOfflineNoteTouchTrace = [];
      for (const eventName of ["pointerdown", "pointerup", "click"]) {
        window.addEventListener(eventName, (event) => {
          const element = event.target instanceof Element ? event.target.closest("[data-offline-note-conversion-overlay] button") : null;
          if (!element) return;
          window.__foxiesDeckOfflineNoteTouchTrace.push({
            type: eventName,
            trusted: event.isTrusted,
            label: element.getAttribute("aria-label") || element.innerText.trim(),
          });
        }, true);
      }
    });

    let convertTouchPoint = null;
    let conversionFailureVisible = false;
    let closeConfirmationOpened = false;
    let closeTouchPoint = null;
    let keepNotesTouchPoint = null;
    let closeConfirmationDismissed = false;
    let noteCountAfterCancel = null;
    const waitForGenerationFailure = async (timeoutMs) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        if (apiResponses.some((response) => response.path.endsWith("/cards/generate-batch") && response.status === 503)) return true;
        await page.waitForTimeout(100);
      }
      return false;
    };
    let generationFailureObserved = await waitForGenerationFailure(1_500);
    if (overlayReady && !generationFailureObserved) {
      const convertButton = overlay.getByRole("button", { name: /Convert all notes|Try again/u }).first();
      const convertButtonReady = await convertButton.waitFor({ state: "visible", timeout: 5_000 }).then(() => true).catch(() => false);
      if (convertButtonReady) {
        const convertBox = await convertButton.boundingBox();
        if (convertBox) {
          convertTouchPoint = await dispatchAndroidTouchTap(page, convertBox.x + convertBox.width / 2, convertBox.y + convertBox.height / 2);
          generationFailureObserved = await waitForGenerationFailure(20_000);
        }
      }
    }
    conversionFailureVisible = await page.waitForFunction(() => {
      const element = document.querySelector("[data-offline-note-conversion-overlay]");
      return element?.getAttribute("data-offline-conversion-state") === "conversion";
    }, undefined, { timeout: 5_000 }).then(() => true).catch(() => false);
    const closeButton = overlay.getByRole("button", { name: "Close", exact: true });
    const closeButtonReady = overlayReady && await closeButton.waitFor({ state: "visible", timeout: 5_000 }).then(() => true).catch(() => false);
    if (closeButtonReady) {
      const closeBox = await closeButton.boundingBox();
      if (closeBox) {
        closeTouchPoint = await dispatchAndroidTouchTap(page, closeBox.x + closeBox.width / 2, closeBox.y + closeBox.height / 2);
        const confirmation = page.getByRole("alertdialog");
        closeConfirmationOpened = await confirmation.waitFor({ state: "visible", timeout: 10_000 }).then(() => true).catch(() => false);
        if (closeConfirmationOpened) {
          const keepNotesButton = confirmation.getByRole("button", { name: "Go back", exact: true });
          const keepNotesBox = await keepNotesButton.boundingBox();
          if (keepNotesBox) {
            keepNotesTouchPoint = await dispatchAndroidTouchTap(page, keepNotesBox.x + keepNotesBox.width / 2, keepNotesBox.y + keepNotesBox.height / 2);
            closeConfirmationDismissed = await confirmation.waitFor({ state: "hidden", timeout: 10_000 }).then(() => true).catch(() => false);
            noteCountAfterCancel = Number(await overlay.getAttribute("data-offline-note-count").catch(() => "0"));
          }
        }
      }
    }
    await page.screenshot({ path: screenshotPath, fullPage: false });
    const touchTrace = await page.evaluate(() => window.__foxiesDeckOfflineNoteTouchTrace ?? []);
    const closeTouchTrusted = touchTrace.some((event) => event.type === "click" && event.trusted && event.label === "Close");
    const keepNotesTouchTrusted = touchTrace.some((event) => event.type === "click" && event.trusted && event.label === "Go back");
    const convertAllTouchTrusted = touchTrace.some((event) => event.type === "click" && event.trusted && /Convert all notes|Try again/u.test(event.label));
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      classification: "offline saved-note generation-failure, close-confirmation and keep-notes path; visual fixture with mocked API, not storage migration acceptance",
      interactionMethod: "ADB touch through Android InputManager; DOM used only to locate controls and inspect state",
      route: await page.evaluate(() => `${location.pathname}${location.search}`),
      landingVisible,
      overlayReady,
      noteCountBefore,
      generationRequestCount: apiPaths.filter((path) => path.endsWith("/cards/generate-batch")).length,
      observedApiPaths: apiPaths.filter((path) => /(?:^|\/)api\//u.test(path)),
      blockedUnmockedMutationPaths,
      generationFailureObserved,
      conversionFailureVisible,
      convertTouchPoint,
      closeTouchPoint,
      closeConfirmationOpened,
      keepNotesTouchPoint,
      closeConfirmationDismissed,
      noteCountAfterCancel,
      touchTrace,
      convertAllTouchTrusted,
      closeTouchTrusted,
      keepNotesTouchTrusted,
      pageErrors,
      failedRequests,
      apiResponses: apiResponses.filter((response) => response.path.endsWith("/cards/generate-batch")),
      screenshotPath: path.relative(root, screenshotPath),
      pass: landingVisible && overlayReady && noteCountBefore > 0 && generationFailureObserved && conversionFailureVisible
        && closeConfirmationOpened && closeTouchTrusted && closeConfirmationDismissed
        && keepNotesTouchTrusted && noteCountAfterCancel === noteCountBefore
        && pageErrors.length === 0 && failedRequests.length === 0,
    };
  } else if (requestedSurfaceTest === "mobile-main-nav-touch") {
    const surfaceResults = [];
    const cases = [
      {
        name: "games",
        href: "/games",
        expectedPath: "/_vite-poc/games",
        readySelector: "[data-games-active]",
      },
      {
        name: "practice",
        href: "/ai-practice",
        expectedPath: "/_vite-poc/ai-practice/de/character",
        readySelector: "[data-ai-practice-character-list]",
      },
      {
        name: "home",
        href: "/_vite-poc",
        expectedPath: "/_vite-poc",
        readySelector: "[data-mobile-landing-dashboard]",
      },
      {
        name: "ask",
        href: "/ask",
        expectedPath: "/_vite-poc/ask/en",
        readySelector: "[data-ask-chat-page]",
      },
      {
        name: "pricing",
        href: "/pricing",
        expectedPath: "/_vite-poc/pricing",
        readySelector: "[data-pricing-page]",
      },
    ];
    const navOnly = process.env.FOXIESDECK_ANDROID_TEST_NAV_ONLY ?? null;
    const selectedCases = navOnly ? cases.filter((surface) => surface.name === navOnly) : cases;
    if (selectedCases.length === 0) throw new Error(`Unknown mobile navigation target: ${navOnly}`);
    await page.evaluate(() => {
      const target = window;
      target.__foxiesDeckMobileNavTrace = [];
      for (const eventName of ["pointerdown", "pointerup", "click"]) {
        window.addEventListener(eventName, (event) => {
          const element = event.target instanceof Element ? event.target.closest("a[href]") : null;
          if (!element?.closest("[data-mobile-main-nav]")) return;
          target.__foxiesDeckMobileNavTrace?.push({
            type: eventName,
            trusted: event.isTrusted,
            href: element.getAttribute("href"),
            time: Math.round(performance.now()),
          });
        }, true);
      }
    });
    for (const surface of selectedCases) {
      const result = { name: surface.name, touchDispatched: false, routeReached: false, contentVisible: false, routeAfterAttempt: null, touchTrace: [], error: null };
      try {
        const trigger = page.locator(`[data-mobile-main-nav] a[href$="${surface.href}"]`);
        await trigger.waitFor({ state: "visible", timeout: 10_000 });
        const touchBox = await trigger.boundingBox();
        if (!touchBox) throw new Error(`${surface.name}: navigation item has no Android touch bounds.`);
        result.touchPoint = await dispatchAndroidTouchTap(
          page,
          touchBox.x + touchBox.width / 2,
          touchBox.y + touchBox.height / 2,
        );
        result.touchDispatched = true;
        await page.waitForFunction((expectedPath) => location.pathname === expectedPath, surface.expectedPath, { timeout: 20_000 });
        result.route = await page.evaluate(() => `${location.pathname}${location.search}`);
        result.routeReached = true;
        result.contentVisible = await page.locator(surface.readySelector).waitFor({ state: "visible", timeout: 20_000 })
          .then(() => true)
          .catch(() => false);
      } catch (error) {
        result.error = error instanceof Error ? error.message : String(error);
      }
      result.routeAfterAttempt = await page.evaluate(() => `${location.pathname}${location.search}`).catch(() => null);
      result.touchTrace = await page.evaluate(() => window.__foxiesDeckMobileNavTrace ?? []).catch(() => []);
      result.passed = result.touchDispatched && result.routeReached && result.contentVisible && !result.error;
      surfaceResults.push(result);
    }
    await page.screenshot({ path: screenshotPath, fullPage: false });
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      classification: "focused mobile route navigation; not full route or feature acceptance",
      interactionMethod: "adb shell input tap through Android InputManager; DOM used only to locate controls and observe route/content, not to trigger navigation",
      route: await page.evaluate(() => `${location.pathname}${location.search}`),
      viewport: await page.evaluate(() => ({ width: innerWidth, height: innerHeight, devicePixelRatio })),
      mobileNavLinks: await page.locator("[data-mobile-main-nav] a").evaluateAll((links) => links.map((link) => ({
        href: link.getAttribute("href"),
        label: link.textContent?.trim(),
        rect: link.getBoundingClientRect().toJSON(),
      }))).catch(() => []),
      landingVisible,
      surfaceResults,
      pageErrors,
      screenshotPath: path.relative(root, screenshotPath),
      pass: landingVisible && surfaceResults.length === selectedCases.length && surfaceResults.every((surface) => surface.passed) && pageErrors.length === 0,
    };
  } else if (requestedSurfaceTest === "android-back-to-landing") {
    // Pricing is only a deterministic route precondition here; the behavior
    // under test is the actual Android KEYCODE_BACK delivered to the shell.
    await navigateToReactRouterRoute(page, "/pricing");
    const pricingRouteReached = await page.waitForFunction(
      () => location.pathname === "/_vite-poc/pricing",
      null,
      { timeout: 20_000 },
    ).then(() => true).catch(() => false);
    const pricingContentVisible = pricingRouteReached && await page.waitForFunction(() => (
      Array.from(document.querySelectorAll("[data-pricing-mobile-view]")).some((element) => {
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return style.display !== "none" && style.visibility !== "hidden" && Number(style.opacity) > 0
          && rect.width > 0 && rect.height > 0;
      })
    ), null, { timeout: 20_000 }).then(() => true).catch(() => false);
    let androidBackDispatched = false;
    let returnedToLandingRoute = false;
    let landingVisibleAfterBack = false;
    let appRemainedForeground = false;
    if (pricingContentVisible) {
      const serial = process.env.FOXIESDECK_ANDROID_DEVICE_SERIAL ?? "emulator-5554";
      execFileSync("adb", ["-s", serial, "shell", "input", "keyevent", "4"], {
        windowsHide: true,
        stdio: "pipe",
      });
      androidBackDispatched = true;
      returnedToLandingRoute = await page.waitForFunction(
        () => location.pathname === "/_vite-poc" || location.pathname === "/_vite-poc/",
        null,
        { timeout: 15_000 },
      ).then(() => true).catch(() => false);
      landingVisibleAfterBack = returnedToLandingRoute
        && await page.locator("[data-mobile-landing-dashboard]").waitFor({ state: "visible", timeout: 15_000 })
          .then(() => true).catch(() => false);
      const activityDump = execFileSync("adb", ["-s", serial, "shell", "dumpsys", "activity", "activities"], {
        windowsHide: true,
        encoding: "utf8",
        stdio: "pipe",
      });
      const expectedPackage = process.env.FOXIESDECK_ANDROID_PACKAGE_NAME ?? "com.LigidTools.Glidecore.vitefullqa2";
      appRemainedForeground = activityDump.split(/\r?\n/u)
        .some((line) => line.includes("topResumedActivity=") && line.includes(expectedPackage));
    }
    await page.screenshot({ path: screenshotPath, fullPage: false });
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      classification: "Android KEYCODE_BACK from a deterministic pricing-route precondition returns to the local Vite landing; route setup is not counted as user navigation",
      interactionMethod: "Playwright SPA route setup only for precondition; actual Android KEYCODE_BACK via adb; no DOM click/history fallback for the back action",
      routeBeforeBack: pricingRouteReached ? "/_vite-poc/pricing" : null,
      pricingRouteReached,
      pricingContentVisible,
      androidBackDispatched,
      returnedToLandingRoute,
      landingVisibleAfterBack,
      appRemainedForeground,
      pageErrors,
      apiPaths,
      apiResponses,
      failedRequests,
      screenshotPath: path.relative(root, screenshotPath),
      pass: landingVisible && pricingRouteReached && pricingContentVisible && androidBackDispatched
        && returnedToLandingRoute && landingVisibleAfterBack && appRemainedForeground
        && pageErrors.length === 0 && failedRequests.length === 0,
    };
  } else if (requestedSurfaceTest === "ai-practice-chat-touch") {
    const touchTrace = [];
    await page.evaluate(() => {
      window.__foxiesDeckAiPracticeTouchTrace = [];
      window.__foxiesDeckAiPracticeRouteTrace = [];
      window.__foxiesDeckAiPracticeFocusTrace = [];
      window.__foxiesDeckAiPracticeLongTasks = [];
      window.__foxiesDeckAiPracticeFrameTicks = 0;
      if (typeof PerformanceObserver === "function") {
        const observer = new PerformanceObserver((list) => {
          window.__foxiesDeckAiPracticeLongTasks.push(...list.getEntries().map((entry) => ({
            startTime: Math.round(entry.startTime),
            duration: Math.round(entry.duration),
            name: entry.name,
          })));
        });
        try { observer.observe({ type: "longtask", buffered: true }); } catch {}
      }
      const countFrame = () => {
        window.__foxiesDeckAiPracticeFrameTicks += 1;
        if (window.__foxiesDeckAiPracticeFrameTicks < 600) requestAnimationFrame(countFrame);
      };
      requestAnimationFrame(countFrame);
      const selector = [
        '[data-mobile-main-nav] a[href$="/ai-practice"]',
        '[data-ai-practice-character-list] a',
        '[data-ai-practice-tier-list] a',
        '[data-chat-composer="bottom"] textarea',
        '[data-chat-composer="bottom"] button[type="submit"]',
        '[data-slow-connection-prompt] button',
      ].join(",");
      for (const type of ["pointerdown", "pointerup", "click"]) {
        document.addEventListener(type, (event) => {
          const element = event.target instanceof Element ? event.target.closest(selector) : null;
          if (!element) return;
          const action = element.matches('[data-mobile-main-nav] a[href$="/ai-practice"]')
            ? "practice-nav"
            : element.matches("[data-ai-practice-character-list] a")
              ? "character"
              : element.matches("[data-ai-practice-tier-list] a")
                ? new URL(element.href).searchParams.get("tier") ?? "tier"
                : element.matches('[data-chat-composer="bottom"] textarea')
                  ? "composer"
                  : element.matches('[data-slow-connection-prompt] button')
                    ? "continue-online"
                    : "send";
          window.__foxiesDeckAiPracticeTouchTrace.push({
            type,
            trusted: event.isTrusted,
            action,
            targetTag: event.target instanceof Element ? event.target.tagName : null,
            targetClass: event.target instanceof Element && typeof event.target.className === "string"
              ? event.target.className.slice(0, 160)
              : null,
            anchorHref: element instanceof HTMLAnchorElement
              ? element.href
              : element.closest("a[href]")?.href ?? null,
            routeAtEvent: `${location.pathname}${location.search}`,
            activeElementTag: document.activeElement?.tagName ?? null,
            defaultPreventedAtCapture: event.defaultPrevented,
          });
        }, true);
      }
      document.addEventListener("click", (event) => {
        const element = event.target instanceof Element
          ? event.target.closest('[data-mobile-main-nav] a[href$="/ai-practice"]')
          : null;
        if (!element) return;
        window.__foxiesDeckAiPracticeRouteTrace.push({
          type: "click-bubble",
          trusted: event.isTrusted,
          defaultPrevented: event.defaultPrevented,
          route: `${location.pathname}${location.search}`,
          href: element.href,
        });
      });
      for (const type of ["foxiesdeck:route-transition", "foxiesdeck:route-transition-cancel", "popstate"]) {
        window.addEventListener(type, () => {
          window.__foxiesDeckAiPracticeRouteTrace.push({
            type,
            route: `${location.pathname}${location.search}`,
            transitionPhase: document.documentElement.dataset.routeTransition ?? null,
          });
        });
      }
      for (const type of ["focusin", "focusout", "beforeinput", "input"]) {
        document.addEventListener(type, (event) => {
          if (!(event.target instanceof HTMLTextAreaElement)
            || !event.target.matches('[data-chat-composer="bottom"] textarea')) return;
          window.__foxiesDeckAiPracticeFocusTrace.push({
            type,
            trusted: event.isTrusted,
            defaultPreventedAtCapture: event.defaultPrevented,
            activeElementTag: document.activeElement?.tagName ?? null,
            valueLength: event.target.value.length,
            disabled: event.target.disabled,
            readOnly: event.target.readOnly,
          });
        }, true);
      }
    });
    const tap = async (locator, action) => {
      await locator.waitFor({ state: "visible", timeout: 15_000 });
      await waitForStableVisibleTouchTarget(locator);
      const box = await locator.boundingBox();
      if (!box) throw new Error(`AI Practice ${action} control has no visible Android touch bounds.`);
      const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      const viewport = await page.evaluate(() => ({
        width: innerWidth,
        height: innerHeight,
        dpr: devicePixelRatio,
        visualViewport: visualViewport ? {
          width: visualViewport.width,
          height: visualViewport.height,
          scale: visualViewport.scale,
          offsetTop: visualViewport.offsetTop,
        } : null,
      }));
      if (point.x < 0 || point.y < 0 || point.x >= viewport.width || point.y >= viewport.height) {
        throw new Error(`AI Practice ${action} target is outside the CSS viewport: ${JSON.stringify({ point, box, viewport })}`);
      }
      return dispatchAndroidTouchTap(page, point.x, point.y);
    };
    const practiceLink = page.locator('[data-mobile-main-nav] a[href$="/ai-practice"]');
    const practiceNavTouchPoint = await tap(practiceLink, "navigation");
    const characterList = page.locator("[data-ai-practice-character-list]");
    const characterListVisible = Boolean(practiceNavTouchPoint)
      && await characterList.waitFor({ state: "visible", timeout: 20_000 }).then(() => true).catch(() => false);
    const routeContentDiagnostics = await page.evaluate(() => {
      const describe = (element) => {
        if (!(element instanceof HTMLElement)) return null;
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return {
          present: true,
          display: style.display,
          visibility: style.visibility,
          opacity: style.opacity,
          rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        };
      };
      const characterList = document.querySelector("[data-ai-practice-character-list]");
      const characterContainer = document.querySelector("[data-ai-practice-character-container]");
      const main = document.querySelector("#main-content");
      const localAssets = performance.getEntriesByType("resource")
        .map((entry) => {
          const url = new URL(entry.name, location.href);
          return { path: url.pathname, durationMs: Math.round(entry.duration), transferSize: entry.transferSize };
        })
        .filter((entry) => entry.path.startsWith("/_vite-poc/assets/"))
        .slice(-20);
      const longTasks = window.__foxiesDeckAiPracticeLongTasks ?? [];
      return {
        route: `${location.pathname}${location.search}`,
        documentReadyState: document.readyState,
        visibilityState: document.visibilityState,
        routeTransition: document.documentElement.dataset.routeTransition ?? null,
        fontsStatus: document.fonts?.status ?? null,
        characterList: describe(characterList),
        characterContainer: describe(characterContainer),
        mainText: main?.textContent?.replace(/\s+/g, " ").trim().slice(0, 220) ?? null,
        frameTicks: window.__foxiesDeckAiPracticeFrameTicks ?? 0,
        longTaskCount: longTasks.length,
        longestTasks: [...longTasks].sort((left, right) => right.duration - left.duration).slice(0, 8),
        localAssets,
      };
    });
    const characterLink = characterList.locator("a").first();
    const characterHref = characterListVisible ? await characterLink.getAttribute("href") : null;
    const characterId = characterHref ? new URL(characterHref, appOrigin).searchParams.get("character") : null;
    const characterTouchPoint = characterId ? await tap(characterLink, "character selection") : null;
    const tierList = page.locator("[data-ai-practice-tier-list]");
    const tierSelectionVisible = Boolean(characterTouchPoint)
      && await tierList.waitFor({ state: "visible", timeout: 15_000 }).then(() => true).catch(() => false);
    const a1Link = tierList.locator('a[href$="tier=A1"]').first();
    const tierTouchPoint = tierSelectionVisible ? await tap(a1Link, "A1 tier") : null;
    const chatPage = page.locator("[data-ai-practice-chat-page]");
    const chatRouteVisible = Boolean(tierTouchPoint)
      && await chatPage.waitFor({ state: "visible", timeout: 20_000 }).then(() => true).catch(() => false);
    const composer = chatPage.locator('[data-chat-composer="bottom"] textarea');
    const composerVisible = chatRouteVisible
      && await composer.waitFor({ state: "visible", timeout: 10_000 }).then(() => true).catch(() => false);
    const typedMessage = "hallo";
    let composerTouchPoint = null;
    let composerFocused = false;
    let androidKeyboardShown = false;
    let composerHitTestBeforeTouch = null;
    let composerStateAfterTouch = null;
    let focusEventTrace = [];
    let typedMessageVisible = false;
    let slowConnectionPromptObserved = false;
    let slowConnectionPromptDismissedByTouch = false;
    let keyboardBackKeptChat = false;
    let sendTouchPoint = null;
    let responseStatus = null;
    let replyVisible = false;
    let scoreResponseObserved = false;
    if (composerVisible) {
      const composerBox = await composer.boundingBox();
      if (!composerBox) throw new Error("AI Practice composer has no visible Android touch bounds.");
      composerHitTestBeforeTouch = await page.evaluate(({ x, y }) => {
        const textarea = document.querySelector('[data-chat-composer="bottom"] textarea');
        const hit = document.elementFromPoint(x, y);
        const describe = (element) => {
          if (!(element instanceof Element)) return null;
          const style = getComputedStyle(element);
          const rect = element.getBoundingClientRect();
          return {
            tag: element.tagName,
            id: element.id || null,
            className: typeof element.className === "string" ? element.className.slice(0, 180) : "",
            role: element.getAttribute("role"),
            pointerEvents: style.pointerEvents,
            visibility: style.visibility,
            display: style.display,
            rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
          };
        };
        return {
          tapCssPoint: { x, y },
          hit: describe(hit),
          hitAncestors: hit ? [hit, hit.parentElement, hit.parentElement?.parentElement].map(describe) : [],
          textarea: textarea instanceof HTMLTextAreaElement ? {
            ...describe(textarea),
            disabled: textarea.disabled,
            readOnly: textarea.readOnly,
            valueLength: textarea.value.length,
            focused: document.activeElement === textarea,
          } : null,
          activeElement: describe(document.activeElement),
          visualViewport: window.visualViewport ? {
            offsetTop: window.visualViewport.offsetTop,
            height: window.visualViewport.height,
          } : null,
        };
      }, { x: composerBox.x + Math.min(90, composerBox.width / 2), y: composerBox.y + composerBox.height / 2 });
      composerTouchPoint = await dispatchAndroidTouchTap(
        page,
        composerBox.x + Math.min(90, composerBox.width / 2),
        composerBox.y + composerBox.height / 2,
      );
      composerFocused = await page.waitForFunction(() => (
        document.activeElement?.matches('[data-chat-composer="bottom"] textarea')
      ), undefined, { timeout: 5_000 }).then(() => true).catch(() => false);
      await page.waitForTimeout(300);
      composerStateAfterTouch = await page.evaluate(() => {
        const textarea = document.querySelector('[data-chat-composer="bottom"] textarea');
        return {
          focused: textarea instanceof HTMLTextAreaElement && document.activeElement === textarea,
          activeElementTag: document.activeElement?.tagName ?? null,
          activeElementId: document.activeElement instanceof Element ? document.activeElement.id || null : null,
          textareaDisabled: textarea instanceof HTMLTextAreaElement ? textarea.disabled : null,
          textareaReadOnly: textarea instanceof HTMLTextAreaElement ? textarea.readOnly : null,
          textareaValueLength: textarea instanceof HTMLTextAreaElement ? textarea.value.length : null,
          focusTrace: window.__foxiesDeckAiPracticeFocusTrace ?? [],
        };
      });
      focusEventTrace = composerStateAfterTouch?.focusTrace ?? [];
      const serial = process.env.FOXIESDECK_ANDROID_DEVICE_SERIAL ?? "emulator-5554";
      const inputMethodDump = execFileSync("adb", ["-s", serial, "shell", "dumpsys", "input_method"], {
        encoding: "utf8",
        windowsHide: true,
        stdio: ["ignore", "pipe", "ignore"],
      });
      androidKeyboardShown = /\bmInputShown=true\b/u.test(inputMethodDump);
      if (composerFocused) {
        const imeDeadline = Date.now() + 8_000;
        while (Date.now() < imeDeadline) {
          const inputMethodDump = execFileSync("adb", ["-s", serial, "shell", "dumpsys", "input_method"], {
            encoding: "utf8",
            windowsHide: true,
            stdio: ["ignore", "pipe", "ignore"],
          });
          if (/\bmInputShown=true\b/u.test(inputMethodDump)) {
            androidKeyboardShown = true;
            break;
          }
          await page.waitForTimeout(200);
        }
        if (androidKeyboardShown) {
          execFileSync("adb", ["-s", serial, "shell", "input", "text", typedMessage], { windowsHide: true, stdio: "pipe" });
          typedMessageVisible = await page.waitForFunction((expected) => {
            const input = document.querySelector('[data-chat-composer="bottom"] textarea');
            return input instanceof HTMLTextAreaElement && input.value === expected;
          }, typedMessage, { timeout: 8_000 }).then(() => true).catch(() => false);
        }
        const slowPrompt = page.locator('[data-slow-connection-prompt="true"]');
        slowConnectionPromptObserved = await slowPrompt.isVisible().catch(() => false);
        if (!typedMessageVisible && slowConnectionPromptObserved) {
          const continueButton = slowPrompt.getByRole("button", { name: "Keep using the app", exact: true });
          await tap(continueButton, "continue online after slow-connection prompt");
          slowConnectionPromptDismissedByTouch = await slowPrompt.waitFor({ state: "hidden", timeout: 5_000 })
            .then(() => true)
            .catch(() => false);
          if (slowConnectionPromptDismissedByTouch) {
            const retryComposerBox = await composer.boundingBox();
            if (!retryComposerBox) throw new Error("AI Practice composer lost its Android touch bounds after prompt dismissal.");
            await dispatchAndroidTouchTap(
              page,
              retryComposerBox.x + Math.min(90, retryComposerBox.width / 2),
              retryComposerBox.y + retryComposerBox.height / 2,
            );
            composerFocused = await page.waitForFunction(() => (
              document.activeElement?.matches('[data-chat-composer="bottom"] textarea')
            ), undefined, { timeout: 5_000 }).then(() => true).catch(() => false);
            const imeDeadline = Date.now() + 8_000;
            while (composerFocused && Date.now() < imeDeadline) {
              const inputMethodDump = execFileSync("adb", ["-s", serial, "shell", "dumpsys", "input_method"], {
                encoding: "utf8",
                windowsHide: true,
                stdio: ["ignore", "pipe", "ignore"],
              });
              if (/\bmInputShown=true\b/u.test(inputMethodDump)) break;
              await page.waitForTimeout(200);
            }
            const keyboardVisibleAgain = /\bmInputShown=true\b/u.test(execFileSync(
              "adb", ["-s", serial, "shell", "dumpsys", "input_method"],
              { encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "ignore"] },
            ));
            androidKeyboardShown = androidKeyboardShown || keyboardVisibleAgain;
            if (composerFocused && keyboardVisibleAgain) {
              const existingText = await composer.inputValue().catch(() => "");
              execFileSync("adb", ["-s", serial, "shell", "input", "keyevent", "123"], { windowsHide: true, stdio: "pipe" });
              for (let index = 0; index < existingText.length; index += 1) {
                execFileSync("adb", ["-s", serial, "shell", "input", "keyevent", "67"], { windowsHide: true, stdio: "pipe" });
              }
              execFileSync("adb", ["-s", serial, "shell", "input", "text", typedMessage], { windowsHide: true, stdio: "pipe" });
              typedMessageVisible = await page.waitForFunction((expected) => {
                const input = document.querySelector('[data-chat-composer="bottom"] textarea');
                return input instanceof HTMLTextAreaElement && input.value === expected;
              }, typedMessage, { timeout: 8_000 }).then(() => true).catch(() => false);
            }
          }
        }
      }
      if (composerFocused && typedMessageVisible) {
        const serial = process.env.FOXIESDECK_ANDROID_DEVICE_SERIAL ?? "emulator-5554";
        execFileSync("adb", ["-s", serial, "shell", "input", "keyevent", "4"], { windowsHide: true, stdio: "pipe" });
        await page.waitForTimeout(400);
        keyboardBackKeptChat = await chatPage.isVisible().catch(() => false)
          && await composer.inputValue().catch(() => "") === typedMessage;
        const sendButton = chatPage.locator('[data-chat-composer="bottom"] button[type="submit"]');
        await sendButton.waitFor({ state: "visible", timeout: 10_000 });
        if (keyboardBackKeptChat && await sendButton.isEnabled()) {
          const chatResponsePromise = page.waitForResponse((response) => {
            const url = new URL(response.url());
            return url.origin === appOrigin && url.pathname.endsWith("/ai-practice/chat")
              && response.request().method() === "POST";
          }, { timeout: 15_000 });
          const scoreResponsePromise = page.waitForResponse((response) => {
            const url = new URL(response.url());
            return url.origin === appOrigin && url.pathname.endsWith("/ai-practice/score")
              && response.request().method() === "POST";
          }, { timeout: 8_000 });
          sendTouchPoint = await tap(sendButton, "send");
          const [chatResponse, scoreResponse] = await Promise.all([
            chatResponsePromise.catch(() => null),
            scoreResponsePromise.catch(() => null),
          ]);
          responseStatus = chatResponse?.status() ?? null;
          scoreResponseObserved = scoreResponse?.status() === 200;
          replyVisible = await page.getByText("Synthetic AI Practice reply for isolated Android QA.", { exact: true })
            .waitFor({ state: "visible", timeout: 10_000 }).then(() => true).catch(() => false);
        }
      }
    }
    const requestMatched = aiPracticeChatRequest?.language === "de"
      && aiPracticeChatRequest?.characterId === characterId
      && aiPracticeChatRequest?.mode === "character"
      && aiPracticeChatRequest?.tier === "A1"
      && aiPracticeChatRequest?.messages?.at(-1)?.role === "user"
      && aiPracticeChatRequest?.messages?.at(-1)?.content === typedMessage;
    const scoreRequestMatchesSharedContext = (request) => request?.language === "de"
      && request?.characterId === characterId
      && request?.userMessage === typedMessage;
    const scoreAwardRequestMatched = aiPracticeScoreRequests.some((request) => (
      scoreRequestMatchesSharedContext(request)
      && request.awardPoints === true
      && request.includeEvaluation === false
    ));
    const scoreEvaluationRequestMatched = aiPracticeScoreRequests.some((request) => (
      scoreRequestMatchesSharedContext(request)
      && request.awardPoints === false
      && request.includeEvaluation === true
    ));
    const scoreRequestMatched = scoreAwardRequestMatched && scoreEvaluationRequestMatched;
    const route = await page.evaluate(() => `${location.pathname}${location.search}`);
    const trace = await page.evaluate(() => window.__foxiesDeckAiPracticeTouchTrace ?? []);
    const navigationDiagnostics = await page.evaluate(() => ({
      link: (() => {
        const element = document.querySelector('[data-mobile-main-nav] a[href$="/ai-practice"]');
        if (!(element instanceof HTMLAnchorElement)) return null;
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return {
          href: element.href,
          rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
          pointerEvents: style.pointerEvents,
          visibility: style.visibility,
          display: style.display,
        };
      })(),
      route: `${location.pathname}${location.search}`,
      transitionPhase: document.documentElement.dataset.routeTransition ?? null,
      trace: window.__foxiesDeckAiPracticeRouteTrace ?? [],
    }));
    touchTrace.push(...trace);
    let screenshotCaptured = false;
    let screenshotError = null;
    try {
      await page.screenshot({ path: screenshotPath, fullPage: false, timeout: 5_000 });
      screenshotCaptured = true;
    } catch (error) {
      screenshotError = error instanceof Error ? error.message : String(error);
    }
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      classification: "AI Practice navigation, character and A1 selection, Android keyboard composition, streamed mocked chat reply, and best-effort score request",
      interactionMethod: "ADB InputManager taps for navigation/character/tier/composer/send, ADB text entry and Android Back; DOM only identifies controls and observes state",
      route,
      landingVisible,
      practiceNavTouchPoint,
      characterListVisible,
      routeContentDiagnostics,
      characterHref,
      characterId,
      characterTouchPoint,
      tierSelectionVisible,
      tierTouchPoint,
      chatRouteVisible,
      composerVisible,
      composerTouchPoint,
      composerHitTestBeforeTouch,
      composerFocused,
      androidKeyboardShown,
      composerStateAfterTouch,
      focusEventTrace,
      typedMessage,
      typedMessageVisible,
      slowConnectionPromptObserved,
      slowConnectionPromptDismissedByTouch,
      keyboardBackKeptChat,
      sendTouchPoint,
      responseStatus,
      requestMatched,
      aiPracticeRequest: aiPracticeChatRequest,
      replyVisible,
      scoreResponseObserved,
      scoreRequestMatched,
      scoreAwardRequestMatched,
      scoreEvaluationRequestMatched,
      aiPracticeScoreRequests,
      scoreResponse: apiResponses.find((response) => response.path.endsWith("/ai-practice/score")) ?? null,
      touchTrace,
      navigationDiagnostics,
      pageErrors,
      apiPaths,
      apiResponses,
      failedRequests,
      blockedUnmockedMutationPaths,
      screenshotCaptured,
      screenshotError,
      screenshotPath: path.relative(root, screenshotPath),
      pass: landingVisible && Boolean(practiceNavTouchPoint) && characterListVisible && Boolean(characterId)
        && Boolean(characterTouchPoint) && tierSelectionVisible && Boolean(tierTouchPoint)
        && chatRouteVisible && composerVisible && Boolean(composerTouchPoint) && composerFocused
        && androidKeyboardShown && typedMessageVisible && keyboardBackKeptChat && Boolean(sendTouchPoint)
        && responseStatus === 200 && requestMatched && replyVisible && scoreResponseObserved && scoreRequestMatched
        && ["practice-nav", "character", "A1", "composer", "send"].every((action) => (
          touchTrace.some((event) => event.type === "click" && event.trusted === true && event.action === action)
        ))
        && (!slowConnectionPromptObserved || (slowConnectionPromptDismissedByTouch
          && touchTrace.some((event) => event.type === "click" && event.trusted === true && event.action === "continue-online")))
        && blockedUnmockedMutationPaths.length === 0 && failedRequests.length === 0 && pageErrors.length === 0,
    };
  } else if (requestedSurfaceTest === "ask-chat-touch") {
    let slowConnectionPromptObserved = false;
    let slowConnectionPromptDismissedByTouch = false;
    let slowConnectionPromptTouchPoint = null;
    let slowConnectionPromptTouchTrace = [];
    const slowPrompt = page.locator('[data-slow-connection-prompt="true"]');
    const dismissSlowPromptByTouch = async () => {
      if (!await slowPrompt.isVisible().catch(() => false)) return false;
      slowConnectionPromptObserved = true;
      const continueButton = slowPrompt.getByRole("button", { name: "Keep using the app", exact: true });
      await continueButton.waitFor({ state: "visible", timeout: 5_000 });
      await continueButton.evaluate((element) => {
        window.__foxiesDeckAskSlowPromptTouchTrace = [];
        for (const type of ["pointerdown", "pointerup", "click"]) {
          element.addEventListener(type, (event) => {
            window.__foxiesDeckAskSlowPromptTouchTrace.push({ type, trusted: event.isTrusted });
          }, { capture: true });
        }
      });
      const box = await continueButton.boundingBox();
      if (!box) throw new Error("Ask flow slow-connection prompt has no Android touch bounds.");
      slowConnectionPromptTouchPoint = await dispatchAndroidTouchTap(page, box.x + box.width / 2, box.y + box.height / 2);
      slowConnectionPromptDismissedByTouch = await slowPrompt.waitFor({ state: "hidden", timeout: 5_000 })
        .then(() => true)
        .catch(() => false);
      slowConnectionPromptTouchTrace = await page.evaluate(() => window.__foxiesDeckAskSlowPromptTouchTrace ?? []);
      return slowConnectionPromptDismissedByTouch
        && slowConnectionPromptTouchTrace.some((event) => event.type === "click" && event.trusted === true);
    };
    await dismissSlowPromptByTouch();
    const askLink = page.locator('[data-mobile-main-nav] a[href$="/ask"]');
    await askLink.waitFor({ state: "visible", timeout: 10_000 });
    const tapAskNavigation = async () => {
      const box = await askLink.boundingBox();
      if (!box) throw new Error("Ask navigation item has no visible Android touch bounds.");
      return dispatchAndroidTouchTap(page, box.x + box.width / 2, box.y + box.height / 2);
    };
    let askNavigationTouchPoint = await tapAskNavigation();
    const expectedAskPath = "/_vite-poc/ask/en";
    let askRouteReached = await page.waitForURL((url) => url.pathname === expectedAskPath, { timeout: 20_000 })
      .then(() => true)
      .catch(() => false);
    if (!askRouteReached && await dismissSlowPromptByTouch()) {
      askNavigationTouchPoint = await tapAskNavigation();
      askRouteReached = await page.waitForURL((url) => url.pathname === expectedAskPath, { timeout: 20_000 })
        .then(() => true)
        .catch(() => false);
    }
    const askPage = page.locator("[data-ask-chat-page]");
    const askPageVisible = askRouteReached && await askPage.waitFor({ state: "visible", timeout: 15_000 }).then(() => true).catch(() => false);
    const composer = page.locator('[data-chat-composer="bottom"] textarea');
    const composerVisible = askPageVisible && await composer.waitFor({ state: "visible", timeout: 10_000 }).then(() => true).catch(() => false);
    let composerTouchPoint = null;
    let typedMessage = "hallo";
    let composerFocused = false;
    let androidKeyboardShown = false;
    let typedMessageVisible = false;
    let observedComposerValue = null;
    let keyboardBackKeptAskPage = false;
    let sendTouchPoint = null;
    let sendPointerTrace = [];
    let askResponseStatus = null;
    let askRequestMatched = false;
    let assistantReplyVisible = false;
    let askMessageGeometry = null;
    if (composerVisible) {
      const composerBox = await composer.boundingBox();
      if (!composerBox) throw new Error("Ask composer has no visible Android touch bounds.");
      composerTouchPoint = await dispatchAndroidTouchTap(
        page,
        composerBox.x + Math.min(90, composerBox.width / 2),
        composerBox.y + composerBox.height / 2,
      );
      composerFocused = await page.waitForFunction(() => document.activeElement?.matches('[data-chat-composer="bottom"] textarea'),
        undefined, { timeout: 5_000 }).then(() => true).catch(() => false);
      if (composerFocused) {
        const serial = process.env.FOXIESDECK_ANDROID_DEVICE_SERIAL ?? "emulator-5554";
        const imeDeadline = Date.now() + 8_000;
        while (Date.now() < imeDeadline) {
          const inputMethodDump = execFileSync("adb", ["-s", serial, "shell", "dumpsys", "input_method"], {
            encoding: "utf8",
            windowsHide: true,
            stdio: ["ignore", "pipe", "ignore"],
          });
          if (/\bmInputShown=true\b/u.test(inputMethodDump)) {
            androidKeyboardShown = true;
            break;
          }
          await page.waitForTimeout(250);
        }
        if (androidKeyboardShown) {
          execFileSync("adb", ["-s", serial, "shell", "input", "text", typedMessage], { windowsHide: true, stdio: "pipe" });
          typedMessageVisible = await page.waitForFunction((expected) => {
            const input = document.querySelector('[data-chat-composer="bottom"] textarea');
            return input instanceof HTMLTextAreaElement && input.value === expected;
          }, typedMessage, { timeout: 8_000 }).then(() => true).catch(() => false);
          observedComposerValue = await composer.inputValue().catch(() => null);
        }
      }
      if (composerFocused && typedMessageVisible) {
        const serial = process.env.FOXIESDECK_ANDROID_DEVICE_SERIAL ?? "emulator-5554";
        execFileSync("adb", ["-s", serial, "shell", "input", "keyevent", "4"], { windowsHide: true, stdio: "pipe" });
        await page.waitForTimeout(400);
        keyboardBackKeptAskPage = await askPage.isVisible().catch(() => false)
          && await composer.inputValue().catch(() => "") === typedMessage;
        const sendButton = page.locator('[data-chat-composer="bottom"] button[type="submit"]');
        await sendButton.waitFor({ state: "visible", timeout: 10_000 });
        if (keyboardBackKeptAskPage && await sendButton.isEnabled()) {
          const sendBox = await sendButton.boundingBox();
          if (!sendBox) throw new Error("Enabled Ask send button has no visible Android touch bounds.");
          await sendButton.evaluate((element) => {
            window.__foxiesDeckAskSendTouchTrace = [];
            for (const type of ["pointerdown", "pointerup", "click"]) {
              element.addEventListener(type, () => window.__foxiesDeckAskSendTouchTrace.push(type), { capture: true });
            }
          });
          const askResponse = page.waitForResponse((response) => {
            const url = new URL(response.url());
            return url.origin === appOrigin && url.pathname.endsWith("/ask/chat")
              && response.request().method() === "POST";
          }, { timeout: 15_000 });
          sendTouchPoint = await dispatchAndroidTouchTap(page, sendBox.x + sendBox.width / 2, sendBox.y + sendBox.height / 2);
          const response = await askResponse;
          askResponseStatus = response.status();
          askRequestMatched = askChatRequest?.locale === "en"
            && askChatRequest?.contextLanguage === "de"
            && askChatRequest?.messages?.at(-1)?.role === "user"
            && askChatRequest?.messages?.at(-1)?.content === typedMessage;
          assistantReplyVisible = await page.getByText("Synthetic FoxiesDeck reply for isolated Android QA.", { exact: true })
            .waitFor({ state: "visible", timeout: 10_000 }).then(() => true).catch(() => false);
          sendPointerTrace = await page.evaluate(() => window.__foxiesDeckAskSendTouchTrace ?? []);
          askMessageGeometry = await page.locator('[data-ask-chat-scroll="true"] article').first().evaluate((article) => {
            const rect = (element) => {
              const box = element.getBoundingClientRect();
              return { x: box.x, y: box.y, width: box.width, height: box.height };
            };
            const outer = article.firstElementChild;
            const bubble = article.querySelector(".rounded-lg");
            const style = bubble ? getComputedStyle(bubble) : null;
            return {
              viewportWidth: window.innerWidth,
              article: rect(article),
              articleClass: article.className,
              outer: outer ? rect(outer) : null,
              outerClass: outer?.className ?? null,
              bubble: bubble ? rect(bubble) : null,
              bubbleText: bubble?.textContent ?? null,
              bubbleStyle: style ? {
                display: style.display,
                width: style.width,
                minWidth: style.minWidth,
                paddingLeft: style.paddingLeft,
                paddingRight: style.paddingRight,
                whiteSpace: style.whiteSpace,
                overflowWrap: style.overflowWrap,
                wordBreak: style.wordBreak,
              } : null,
            };
          });
        }
      }
    }
    await page.screenshot({ path: screenshotPath, fullPage: false });
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      classification: "Ask route, Android keyboard composer, and mocked chat response; no live AI request or visual parity",
      interactionMethod: "ADB InputManager navigation/send taps, ADB text entry, and Android Back; DOM used only for locating controls and observing state",
      route: await page.evaluate(() => `${location.pathname}${location.search}`),
      landingVisible,
      askNavigationTouchPoint,
      slowConnectionPromptObserved,
      slowConnectionPromptDismissedByTouch,
      slowConnectionPromptTouchPoint,
      slowConnectionPromptTouchTrace,
      askRouteReached,
      askPageVisible,
      composerVisible,
      composerTouchPoint,
      composerFocused,
      androidKeyboardShown,
      typedMessage,
      typedMessageVisible,
      observedComposerValue,
      keyboardBackKeptAskPage,
      sendTouchPoint,
      sendPointerTrace,
      askResponseStatus,
      askRequest: askChatRequest ? {
        locale: askChatRequest.locale,
        contextLanguage: askChatRequest.contextLanguage,
        messages: askChatRequest.messages,
      } : null,
      askRequestMatched,
      assistantReplyVisible,
      askMessageGeometry,
      pageErrors,
      screenshotPath: path.relative(root, screenshotPath),
      pass: landingVisible && askRouteReached && askPageVisible && composerVisible && composerFocused
        && androidKeyboardShown && typedMessageVisible && keyboardBackKeptAskPage && Boolean(sendTouchPoint)
        && sendPointerTrace.includes("pointerdown") && sendPointerTrace.includes("pointerup")
        && sendPointerTrace.includes("click") && askResponseStatus === 200 && askRequestMatched
        && assistantReplyVisible && pageErrors.length === 0
        && (!slowConnectionPromptObserved || (slowConnectionPromptDismissedByTouch
          && slowConnectionPromptTouchTrace.some((event) => event.type === "click" && event.trusted === true))),
    };
  } else if (requestedSurfaceTest === "word-challenge-complete-level-touch") {
    const gamesLink = page.locator('[data-mobile-main-nav] a[href$="/games"]');
    await gamesLink.waitFor({ state: "visible", timeout: 10_000 });
    const gamesLinkBox = await gamesLink.boundingBox();
    if (!gamesLinkBox) throw new Error("Games navigation item has no visible Android touch bounds.");
    const gamesNavigationTouchPoint = await dispatchAndroidTouchTap(
      page,
      gamesLinkBox.x + gamesLinkBox.width / 2,
      gamesLinkBox.y + gamesLinkBox.height / 2,
    );
    const gamesRouteReached = await page.waitForURL((url) => url.pathname === "/_vite-poc/games", { timeout: 20_000 })
      .then(() => true).catch(() => false);
    const gamesRoot = page.locator("[data-games-active]");
    const gamesRootVisible = gamesRouteReached
      && await gamesRoot.waitFor({ state: "visible", timeout: 15_000 }).then(() => true).catch(() => false);
    const gameOption = gamesRoot.locator('[data-game-select="wordChallenge"]');
    const gameOptionBox = gamesRootVisible ? await gameOption.boundingBox() : null;
    if (gamesRootVisible && !gameOptionBox) throw new Error("Word Challenge has no visible Android selection target.");
    const selectionTouchPoint = gameOptionBox
      ? await dispatchAndroidTouchTap(page, gameOptionBox.x + gameOptionBox.width / 2, gameOptionBox.y + gameOptionBox.height / 2)
      : null;
    const selectedGame = gameOptionBox && await page.waitForFunction(() => (
      document.querySelector('[data-game-select="wordChallenge"]')?.getAttribute("aria-pressed") === "true"
    ), undefined, { timeout: 10_000 }).then(() => true).catch(() => false);
    const playButton = selectedGame ? gamesRoot.locator('[data-game-launch="wordChallenge"]') : null;
    const playButtonBox = playButton ? await playButton.boundingBox() : null;
    if (selectedGame && !playButtonBox) throw new Error("Word Challenge Play button has no visible Android touch bounds.");
    const playTouchPoint = playButtonBox
      ? await dispatchAndroidTouchTap(page, playButtonBox.x + playButtonBox.width / 2, playButtonBox.y + playButtonBox.height / 2)
      : null;
    const expectedGamePath = "/_vite-poc/games/word-challenge";
    const gameRouteReached = await page.waitForURL((url) => url.pathname === expectedGamePath, { timeout: 20_000 })
      .then(() => true).catch(() => false);
    const gameUiReady = gameRouteReached
      && await page.locator("[data-game-ui-ready]").waitFor({ state: "visible", timeout: 20_000 }).then(() => true).catch(() => false);
    const launchCoverClosed = gameUiReady
      && await page.locator("[data-game-launch-cover]").waitFor({ state: "hidden", timeout: 12_000 }).then(() => true).catch(() => false);
    const correctAnswer = page.getByRole("button", { name: "Correct", exact: true });
    const questionReady = launchCoverClosed
      && await correctAnswer.waitFor({ state: "visible", timeout: 15_000 }).then(() => true).catch(() => false);
    const correctAnswerTouchPoints = [];
    const answerTransitionSettled = [];
    const progressTransitions = [];
    if (questionReady) {
      await page.evaluate(() => {
        window.__foxiesDeckWordChallengeCorrectTrace = [];
        for (const type of ["pointerdown", "pointerup", "click"]) {
          document.addEventListener(type, (event) => {
            const button = event.target instanceof Element ? event.target.closest("button") : null;
            if (button?.textContent?.trim() === "Correct") window.__foxiesDeckWordChallengeCorrectTrace.push(type);
          }, true);
        }
      });
      for (let answerIndex = 0; answerIndex < 7; answerIndex += 1) {
        const transitionSettled = await page.waitForFunction(() => {
          const currentScreen = document.querySelector('[data-game-ui-transition-screen="current"]');
          return !currentScreen || currentScreen.getAnimations().every((animation) => animation.playState !== "running");
        }, undefined, { timeout: 5_000 }).then(() => true).catch(() => false);
        answerTransitionSettled.push(transitionSettled);
        if (!transitionSettled) break;
        const previousProgress = await page.locator('[data-game-header-item="progress"]').textContent();
        const answerBox = await correctAnswer.boundingBox();
        if (!answerBox) throw new Error(`Word Challenge correct answer ${answerIndex + 1} has no visible Android touch bounds.`);
        if (answerIndex === 6) {
          await page.evaluate(() => {
            const startedAt = performance.now();
            let lastSampleAt = -Infinity;
            window.__foxiesDeckWordChallengeRewardDisplayTrace = [];
            const sample = (now) => {
              if (now - lastSampleAt >= 100) {
                const container = document.querySelector("[data-game-result-reward-displays]");
                const score = container?.querySelector("[data-main-points-display]");
                const value = score?.querySelector(".text-lg.font-bold");
                window.__foxiesDeckWordChallengeRewardDisplayTrace.push({
                  elapsedMs: Math.round(now - startedAt),
                  containerPresent: Boolean(container),
                  opacity: container ? Number.parseFloat(getComputedStyle(container).opacity) : null,
                  scoreText: value?.textContent?.trim() ?? null,
                  scoreRect: score ? (() => {
                    const rect = score.getBoundingClientRect();
                    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
                  })() : null,
                });
                lastSampleAt = now;
              }
              if (now - startedAt < 15_000) window.requestAnimationFrame(sample);
            };
            window.requestAnimationFrame(sample);
          });
        }
        correctAnswerTouchPoints.push(await dispatchAndroidTouchTap(
          page,
          answerBox.x + answerBox.width / 2,
          answerBox.y + answerBox.height / 2,
        ));
        const advanced = await page.waitForFunction(({ previous, finalAnswer }) => {
          if (finalAnswer) return Boolean(document.querySelector('[data-game-result-action="play"]'));
          return (document.querySelector('[data-game-header-item="progress"]')?.textContent?.trim() ?? null) !== previous;
        }, { previous: previousProgress, finalAnswer: answerIndex === 6 }, { timeout: 10_000 })
          .then(() => true).catch(() => false);
        const currentProgress = await page.locator('[data-game-header-item="progress"]').textContent().catch(() => null);
        progressTransitions.push({ answerIndex: answerIndex + 1, previousProgress, currentProgress, advanced });
        if (!advanced) break;
      }
    }
    const levelComplete = await page.locator('[data-game-result-action="play"]')
      .waitFor({ state: "visible", timeout: 10_000 }).then(() => true).catch(() => false);
    const pointsRewardAnimationReachedTen = levelComplete
      && await page.waitForFunction(() => {
        const rewardDisplays = document.querySelector("[data-game-result-reward-displays]");
        const score = rewardDisplays?.querySelector("[data-main-points-display]");
        return Boolean(rewardDisplays && score
          && Number.parseFloat(getComputedStyle(rewardDisplays).opacity) >= 0.95
          && score.textContent?.trim() === "10");
      }, undefined, { timeout: 10_000 }).then(() => true).catch(() => false);
    const pointsRewardAnimationTrace = await page.evaluate(() => {
      const samples = window.__foxiesDeckWordChallengeRewardDisplayTrace ?? [];
      const validOpacities = samples.map((sample) => sample.opacity).filter((value) => Number.isFinite(value));
      return {
        sampleCount: samples.length,
        peakOpacity: validOpacities.length ? Math.max(...validOpacities) : null,
        observedScoreTexts: [...new Set(samples.map((sample) => sample.scoreText).filter((value) => value !== null))],
        visibleScoreTenSamples: samples.filter((sample) => sample.opacity >= 0.95 && sample.scoreText === "10").length,
        firstSamples: samples.slice(0, 5),
        lastSamples: samples.slice(-5),
      };
    });
    const correctAnswerPointerTrace = await page.evaluate(() => window.__foxiesDeckWordChallengeCorrectTrace ?? []);
    const localGameProgress = await page.evaluate(() => {
      try {
        return JSON.parse(localStorage.getItem("foxiesdeck:games:progress") ?? "null")?.state?.progress?.wordChallenge ?? null;
      } catch {
        return null;
      }
    });
    const syntheticProfile = await page.evaluate((cacheKey) => {
      try {
        return JSON.parse(localStorage.getItem(cacheKey) ?? "null")?.profile ?? null;
      } catch {
        return null;
      }
    }, profileCacheKey);
    await page.screenshot({ path: screenshotPath, fullPage: false });
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      classification: "Word Challenge full level using seven deterministic correct answers, local progress/reward reconciliation through mocked v1 API; no live reward write",
      interactionMethod: "ADB InputManager taps for navigation, game selection, start, and every answer; DOM used only for locating controls and observing state",
      route: await page.evaluate(() => `${location.pathname}${location.search}`),
      gamesNavigationTouchPoint,
      gamesRouteReached,
      gamesRootVisible,
      selectionTouchPoint,
      selectedGame,
      playTouchPoint,
      gameRouteReached,
      gameUiReady,
      launchCoverClosed,
      questionReady,
      correctAnswerTouchPoints,
      answerTransitionSettled,
      correctAnswerPointerTrace,
      progressTransitions,
      levelComplete,
      pointsRewardAnimationReachedTen,
      pointsRewardAnimationTrace,
      gamePointsRequest,
      gamePointsResult,
      localGameProgress,
      syntheticGamePoints: syntheticProfile?.gamePoints ?? null,
      pageErrors,
      apiPaths,
      apiResponses,
      failedRequests,
      screenshotPath: path.relative(root, screenshotPath),
      pass: gamesRouteReached && gamesRootVisible && selectedGame && Boolean(playTouchPoint)
        && gameRouteReached && gameUiReady && launchCoverClosed && questionReady
        && correctAnswerTouchPoints.length === 7 && answerTransitionSettled.length === 7
        && answerTransitionSettled.every(Boolean)
        && correctAnswerPointerTrace.filter((event) => event === "click").length === 7
        && progressTransitions.length === 7 && progressTransitions.every((transition) => transition.advanced)
        && levelComplete && pointsRewardAnimationReachedTen
        && gamePointsRequest?.operation === "game_points" && gamePointsRequest?.level === 1
        && gamePointsResult?.status === "success"
        && localGameProgress?.currentLevel === 2 && localGameProgress?.bestLevel === 1
        && localGameProgress?.totalPoints === 10 && syntheticProfile?.gamePoints === 10
        && pageErrors.length === 0,
    };
  } else if (requestedSurfaceTest === "memory-game-complete-level-touch") {
    const gamesLink = page.locator('[data-mobile-main-nav] a[href$="/games"]');
    await gamesLink.waitFor({ state: "visible", timeout: 10_000 });
    const gamesLinkBox = await gamesLink.boundingBox();
    if (!gamesLinkBox) throw new Error("Games navigation item has no visible Android touch bounds.");
    const gamesNavigationTouchPoint = await dispatchAndroidTouchTap(
      page,
      gamesLinkBox.x + gamesLinkBox.width / 2,
      gamesLinkBox.y + gamesLinkBox.height / 2,
    );
    const gamesRouteReached = await page.waitForURL((url) => url.pathname === "/_vite-poc/games", { timeout: 20_000 })
      .then(() => true).catch(() => false);
    const gamesRoot = page.locator("[data-games-active]");
    const gamesRootVisible = gamesRouteReached
      && await gamesRoot.waitFor({ state: "visible", timeout: 15_000 }).then(() => true).catch(() => false);
    const gameSelectionAnimationsSettled = gamesRootVisible && await page.waitForFunction(() => {
      const options = Array.from(document.querySelectorAll("[data-game-select]"));
      return options.length === 3 && options.every((option) => (
        option.getAnimations({ subtree: true }).every((animation) => animation.playState !== "running")
      ));
    }, undefined, { timeout: 8_000 }).then(() => true).catch(() => false);
    const gameSelectionBeforeTouch = gamesRootVisible ? await page.locator("[data-game-select]").evaluateAll((elements) => (
      elements.map((element) => ({
        game: element.getAttribute("data-game-select"),
        selected: element.getAttribute("aria-pressed"),
        rect: element.getBoundingClientRect().toJSON(),
      }))
    )) : [];
    const gameOption = gamesRoot.locator('[data-game-select="memory"]');
    const gameOptionBox = gameSelectionAnimationsSettled ? await gameOption.boundingBox() : null;
    if (gamesRootVisible && !gameOptionBox) throw new Error("Memory game has no visible Android selection target.");
    const memoryTouchHitsTarget = gameOptionBox && await gameOption.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const target = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return target === element || (target instanceof Node && element.contains(target));
    });
    let selectionPointerTrace = [];
    const selectionTouchPoint = gameOptionBox
      ? await gameOption.evaluate((element) => {
        window.__foxiesDeckMemorySelectionTrace = [];
        for (const type of ["pointerdown", "pointerup", "click"]) {
          element.addEventListener(type, () => window.__foxiesDeckMemorySelectionTrace.push(type), { capture: true });
        }
      }).then(() => dispatchAndroidTouchTap(page, gameOptionBox.x + gameOptionBox.width / 2, gameOptionBox.y + gameOptionBox.height / 2))
      : null;
    selectionPointerTrace = await page.evaluate(() => window.__foxiesDeckMemorySelectionTrace ?? []);
    const selectedGame = gameOptionBox && await page.waitForFunction(() => (
      document.querySelector('[data-game-select="memory"]')?.getAttribute("aria-pressed") === "true"
    ), undefined, { timeout: 10_000 }).then(() => true).catch(() => false);
    const playButton = selectedGame ? gamesRoot.locator('[data-game-launch="memory"]') : null;
    const playButtonBox = playButton ? await playButton.boundingBox() : null;
    if (selectedGame && !playButtonBox) throw new Error("Memory game Play button has no visible Android touch bounds.");
    const playTouchPoint = playButtonBox
      ? await dispatchAndroidTouchTap(page, playButtonBox.x + playButtonBox.width / 2, playButtonBox.y + playButtonBox.height / 2)
      : null;
    const expectedGamePath = "/_vite-poc/games/memory";
    const gameRouteReached = await page.waitForURL((url) => url.pathname === expectedGamePath, { timeout: 20_000 })
      .then(() => true).catch(() => false);
    const gameUiReady = gameRouteReached
      && await page.locator("[data-game-ui-ready]").waitFor({ state: "visible", timeout: 20_000 }).then(() => true).catch(() => false);
    const launchCoverClosed = gameUiReady
      && await page.locator("[data-game-launch-cover]").waitFor({ state: "hidden", timeout: 12_000 }).then(() => true).catch(() => false);
    const cardsRevealed = launchCoverClosed && await page.waitForFunction(() => {
      const cards = Array.from(document.querySelectorAll("button[data-memory-card]"));
      return cards.length === 8 && cards.every((card) => card.getAttribute("data-card-face") === "front");
    }, undefined, { timeout: 12_000 }).then(() => true).catch(() => false);
    const revealedCards = cardsRevealed ? await page.locator("button[data-memory-card]").evaluateAll((elements) => (
      elements.map((element) => ({ id: element.getAttribute("data-memory-card"), label: element.getAttribute("aria-label") }))
    )) : [];
    const pairBuckets = new Map();
    for (const card of revealedCards) {
      if (typeof card.id !== "string" || typeof card.label !== "string" || card.label === "Reveal memory card") continue;
      pairBuckets.set(card.label, [...(pairBuckets.get(card.label) ?? []), card.id]);
    }
    const memoryPairs = [...pairBuckets.entries()]
      .filter(([, ids]) => ids.length === 2)
      .map(([term, ids]) => ({ term, cardIds: ids }));
    const revealMatchedTerms = memoryPairs.length === 4 && await page.waitForFunction(() => {
      const cards = Array.from(document.querySelectorAll("button[data-memory-card]"));
      return cards.length === 8 && cards.every((card) => card.getAttribute("data-card-face") === "back");
    }, undefined, { timeout: 10_000 }).then(() => true).catch(() => false);
    const cardLayoutScreenshotPath = screenshotPath.replace(/\.png$/u, "-card-layout.png");
    const rawCardLayout = revealMatchedTerms ? await page.locator("button[data-memory-card]").evaluateAll((elements) => (
      elements.map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          id: element.getAttribute("data-memory-card"),
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height,
          centerX: rect.x + rect.width / 2,
          centerY: rect.y + rect.height / 2,
        };
      })
    )) : [];
    const cardLayout = await page.evaluate(({ raw, touchPoint }) => raw.map((card) => {
      const screenX = Math.round(touchPoint.usedOffset.x + card.centerX * touchPoint.devicePixelRatio);
      const screenY = Math.round(touchPoint.usedOffset.y + card.centerY * touchPoint.devicePixelRatio);
      return {
        ...card,
        screenX,
        screenY,
        withinDisplay: screenX >= 0 && screenX < touchPoint.displaySize.width
          && screenY >= 0 && screenY < touchPoint.displaySize.height,
      };
    }), { raw: rawCardLayout, touchPoint: gamesNavigationTouchPoint });
    const cardsWithinDisplay = cardLayout.length === 8 && cardLayout.every((card) => card.withinDisplay);
    if (revealMatchedTerms) await page.screenshot({ path: cardLayoutScreenshotPath, fullPage: false });
    const cardTouchPoints = [];
    const cardTransitionSettled = [];
    const progressTransitions = [];
    if (revealMatchedTerms && cardsWithinDisplay) {
      await page.evaluate(() => {
        window.__foxiesDeckMemoryCardTrace = [];
        for (const type of ["pointerdown", "pointerup", "click"]) {
          document.addEventListener(type, (event) => {
            const button = event.target instanceof Element ? event.target.closest("button[data-memory-card]") : null;
            if (button) window.__foxiesDeckMemoryCardTrace.push({ type, id: button.getAttribute("data-memory-card") });
          }, true);
        }
      });
      for (const [pairIndex, pair] of memoryPairs.entries()) {
        const previousProgress = await page.locator('[data-game-header-item="progress"]').textContent();
        for (const cardId of pair.cardIds) {
          const card = page.locator(`button[data-memory-card="${cardId}"]`);
          const box = await card.boundingBox();
          if (!box) throw new Error(`Memory card ${cardId} has no visible Android touch bounds.`);
          cardTouchPoints.push({
            cardId,
            point: await dispatchAndroidTouchTap(page, box.x + box.width / 2, box.y + box.height / 2),
          });
          const cardFlipped = await page.waitForFunction((id) => (
            document.querySelector(`button[data-memory-card="${id}"]`)?.getAttribute("data-card-face") === "front"
          ), cardId, { timeout: 5_000 }).then(() => true).catch(() => false);
          cardTransitionSettled.push(cardFlipped);
          if (!cardFlipped) break;
        }
        if (cardTransitionSettled.slice(-2).some((settled) => !settled)) break;
        const advanced = await page.waitForFunction(({ previous, finalPair }) => {
          if (finalPair) return Boolean(document.querySelector('[data-game-result-action="play"]'))
            || (document.querySelector('[data-game-header-item="progress"]')?.textContent?.trim() ?? null) !== previous;
          return (document.querySelector('[data-game-header-item="progress"]')?.textContent?.trim() ?? null) !== previous;
        }, { previous: previousProgress, finalPair: pairIndex === memoryPairs.length - 1 }, { timeout: 10_000 })
          .then(() => true).catch(() => false);
        const currentProgress = await page.locator('[data-game-header-item="progress"]').textContent().catch(() => null);
        progressTransitions.push({ pairIndex: pairIndex + 1, previousProgress, currentProgress, advanced });
        if (!advanced) break;
      }
    }
    const levelComplete = await page.locator('[data-game-result-action="play"]')
      .waitFor({ state: "visible", timeout: 10_000 }).then(() => true).catch(() => false);
    const pointsRewardAnimationReachedTen = levelComplete
      && await page.waitForFunction(() => {
        const rewardDisplays = document.querySelector("[data-game-result-reward-displays]");
        const score = rewardDisplays?.querySelector("[data-main-points-display]");
        return Boolean(rewardDisplays && score
          && Number.parseFloat(getComputedStyle(rewardDisplays).opacity) >= 0.95
          && score.textContent?.trim() === "10");
      }, undefined, { timeout: 10_000 }).then(() => true).catch(() => false);
    const cardPointerTrace = await page.evaluate(() => window.__foxiesDeckMemoryCardTrace ?? []);
    const localGameProgress = await page.evaluate(() => {
      try {
        return JSON.parse(localStorage.getItem("foxiesdeck:games:progress") ?? "null")?.state?.progress?.memory ?? null;
      } catch {
        return null;
      }
    });
    const syntheticProfile = await page.evaluate((cacheKey) => {
      try {
        return JSON.parse(localStorage.getItem(cacheKey) ?? "null")?.profile ?? null;
      } catch {
        return null;
      }
    }, profileCacheKey);
    await page.screenshot({ path: screenshotPath, fullPage: false });
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      classification: "Memory game full level using eight card touches, local progress/reward reconciliation through mocked v1 API; no live reward write",
      interactionMethod: "ADB InputManager taps for navigation, game selection, launch, and every card; DOM used only to identify visible matching terms, locate controls, and observe state",
      route: await page.evaluate(() => `${location.pathname}${location.search}`),
      gamesNavigationTouchPoint,
      gamesRouteReached,
      gamesRootVisible,
      gameSelectionAnimationsSettled,
      gameSelectionBeforeTouch,
      memoryTouchHitsTarget,
      selectionTouchPoint,
      selectionPointerTrace,
      selectedGame,
      playTouchPoint,
      gameRouteReached,
      gameUiReady,
      launchCoverClosed,
      cardsRevealed,
      revealedCardCount: revealedCards.length,
      matchingTermPairCount: memoryPairs.length,
      revealMatchedTerms,
      memoryPairs,
      cardLayout,
      cardsWithinDisplay,
      cardLayoutScreenshotPath: revealMatchedTerms ? path.relative(root, cardLayoutScreenshotPath) : null,
      cardTouchPoints,
      cardTransitionSettled,
      cardPointerTrace,
      progressTransitions,
      levelComplete,
      pointsRewardAnimationReachedTen,
      gamePointsRequest,
      gamePointsResult,
      localGameProgress,
      syntheticGamePoints: syntheticProfile?.gamePoints ?? null,
      pageErrors,
      apiPaths,
      apiResponses,
      failedRequests,
      screenshotPath: path.relative(root, screenshotPath),
      pass: gamesRouteReached && gamesRootVisible && selectedGame && Boolean(playTouchPoint)
        && gameRouteReached && gameUiReady && launchCoverClosed && cardsRevealed
        && revealedCards.length === 8 && memoryPairs.length === 4 && revealMatchedTerms && cardsWithinDisplay
        && cardTouchPoints.length === 8 && cardTransitionSettled.length === 8
        && cardTransitionSettled.every(Boolean)
        && cardPointerTrace.filter((event) => event.type === "click").length === 8
        && progressTransitions.length === 4 && progressTransitions.every((transition) => transition.advanced)
        && levelComplete && pointsRewardAnimationReachedTen
        && gamePointsRequest?.operation === "game_points" && gamePointsRequest?.level === 1
        && gamePointsResult?.status === "success"
        && localGameProgress?.currentLevel === 2 && localGameProgress?.bestLevel === 1
        && localGameProgress?.totalPoints === 10 && syntheticProfile?.gamePoints === 10
        && pageErrors.length === 0,
    };
  } else if (requestedSurfaceTest === "word-match-incorrect-pair-touch") {
    const tap = async (locator, label) => {
      await locator.waitFor({ state: "visible", timeout: 10_000 });
      const box = await locator.boundingBox();
      if (!box || box.width <= 0 || box.height <= 0) {
        throw new Error(`Word Match ${label} has no visible Android touch bounds.`);
      }
      return dispatchAndroidTouchTap(page, box.x + box.width / 2, box.y + box.height / 2);
    };
    const gamesLink = page.locator('[data-mobile-main-nav] a[href$="/games"]');
    const gamesNavigationTouchPoint = await tap(gamesLink, "Games navigation");
    const gamesRouteReached = await page.waitForURL((url) => url.pathname === "/_vite-poc/games", { timeout: 20_000 })
      .then(() => true).catch(() => false);
    const gamesRoot = page.locator("[data-games-active]");
    const gamesRootVisible = gamesRouteReached
      && await gamesRoot.waitFor({ state: "visible", timeout: 15_000 }).then(() => true).catch(() => false);
    const selectionAnimationsSettled = gamesRootVisible && await page.waitForFunction(() => {
      const options = Array.from(document.querySelectorAll("[data-game-select]"));
      return options.length === 3 && options.every((option) => (
        option.getAnimations({ subtree: true }).every((animation) => animation.playState !== "running")
      ));
    }, undefined, { timeout: 8_000 }).then(() => true).catch(() => false);
    const gameOption = gamesRoot.locator('[data-game-select="wordMatch"]');
    const gameSelectionTouchPoint = selectionAnimationsSettled ? await tap(gameOption, "Word Match selection") : null;
    const selectedGame = Boolean(gameSelectionTouchPoint)
      && await page.waitForFunction(() => (
        document.querySelector('[data-game-select="wordMatch"]')?.getAttribute("aria-pressed") === "true"
      ), undefined, { timeout: 10_000 }).then(() => true).catch(() => false);
    const playButton = selectedGame ? gamesRoot.locator('[data-game-launch="wordMatch"]') : null;
    const playTouchPoint = playButton ? await tap(playButton, "Play") : null;
    const gameRouteReached = Boolean(playTouchPoint)
      && await page.waitForURL((url) => url.pathname === "/_vite-poc/games/word-match", { timeout: 20_000 })
        .then(() => true).catch(() => false);
    const gameUiReady = gameRouteReached
      && await page.locator("[data-game-ui-ready]").waitFor({ state: "visible", timeout: 20_000 }).then(() => true).catch(() => false);
    const launchCoverClosed = gameUiReady
      && await page.locator("[data-game-launch-cover]").waitFor({ state: "hidden", timeout: 12_000 }).then(() => true).catch(() => false);
    const matchButtons = page.locator("button[data-word-match-source-key]");
    const boardReady = launchCoverClosed
      && await page.waitForFunction(() => document.querySelectorAll("button[data-word-match-source-key]").length === 8,
        undefined, { timeout: 10_000 }).then(() => true).catch(() => false);
    const boardItems = boardReady ? await matchButtons.evaluateAll((elements) => elements.map((element, index) => ({
      index,
      sourceKey: element.getAttribute("data-word-match-source-key"),
      side: element.getAttribute("data-word-match-side"),
      label: element.textContent?.trim() ?? "",
    }))) : [];
    const pairsBySource = new Map();
    for (const item of boardItems) {
      if (typeof item.sourceKey !== "string" || !["term", "meaning"].includes(item.side ?? "")) continue;
      const pair = pairsBySource.get(item.sourceKey) ?? {};
      pair[item.side] = item;
      pairsBySource.set(item.sourceKey, pair);
    }
    const pairs = [...pairsBySource.entries()]
      .map(([sourceKey, pair]) => ({ sourceKey, term: pair.term ?? null, meaning: pair.meaning ?? null }))
      .filter((pair) => pair.term && pair.meaning);
    const firstPair = pairs[0] ?? null;
    const secondPair = pairs.find((pair) => pair.sourceKey !== firstPair?.sourceKey) ?? null;
    const progressBefore = boardReady
      ? await page.locator('[data-game-header-item="progress"]').textContent()
      : null;
    await page.evaluate(() => {
      window.__foxiesDeckWordMatchWrongPairTrace = [];
      for (const type of ["pointerdown", "pointerup", "click"]) {
        document.addEventListener(type, (event) => {
          const button = event.target instanceof Element
            ? event.target.closest("button[data-word-match-source-key]")
            : null;
          if (!button) return;
          window.__foxiesDeckWordMatchWrongPairTrace.push({
            type,
            trusted: event.isTrusted,
            sourceKey: button.getAttribute("data-word-match-source-key"),
            side: button.getAttribute("data-word-match-side"),
          });
        }, true);
      }
    });
    const firstTermTouchPoint = firstPair ? await tap(matchButtons.nth(firstPair.term.index), "first term") : null;
    const firstTermSelected = Boolean(firstTermTouchPoint) && await page.waitForFunction(({ key }) => (
      Array.from(document.querySelectorAll("button[data-word-match-source-key]")).some((button) => (
        button.getAttribute("data-word-match-source-key") === key
          && button.getAttribute("data-word-match-side") === "term"
          && button.getAttribute("data-word-match-selected") === "true"
      ))
    ), { key: firstPair?.sourceKey }, { timeout: 5_000 }).then(() => true).catch(() => false);
    const wrongMeaningTouchPoint = firstTermSelected && secondPair
      ? await tap(matchButtons.nth(secondPair.meaning.index), "incorrect meaning")
      : null;
    const wrongFeedbackVisible = Boolean(wrongMeaningTouchPoint) && await page.waitForFunction(({ firstKey, secondKey }) => {
      const buttons = Array.from(document.querySelectorAll("button[data-word-match-source-key]"));
      const first = buttons.find((button) => button.getAttribute("data-word-match-source-key") === firstKey
        && button.getAttribute("data-word-match-side") === "term");
      const second = buttons.find((button) => button.getAttribute("data-word-match-source-key") === secondKey
        && button.getAttribute("data-word-match-side") === "meaning");
      return Boolean(first && second)
        && first.getAttribute("data-word-match-selected") === "true"
        && second.getAttribute("data-word-match-selected") === "true"
        && first.getAttribute("data-word-match-matched") !== "true"
        && second.getAttribute("data-word-match-matched") !== "true"
        && first.classList.contains("animate-word-match-shake")
        && second.classList.contains("animate-word-match-shake");
    }, { firstKey: firstPair?.sourceKey, secondKey: secondPair?.sourceKey }, { timeout: 5_000 }).then(() => true).catch(() => false);
    const progressAfterWrongPair = boardReady
      ? await page.locator('[data-game-header-item="progress"]').textContent()
      : null;
    const wrongPairReset = wrongFeedbackVisible && await page.waitForFunction(({ firstKey, secondKey }) => {
      const buttons = Array.from(document.querySelectorAll("button[data-word-match-source-key]"));
      const affected = buttons.filter((button) => [firstKey, secondKey].includes(button.getAttribute("data-word-match-source-key")));
      return affected.length === 4 && affected.every((button) => (
        button.getAttribute("data-word-match-selected") !== "true"
          && button.getAttribute("data-word-match-matched") !== "true"
          && !button.classList.contains("animate-word-match-shake")
      ));
    }, { firstKey: firstPair?.sourceKey, secondKey: secondPair?.sourceKey }, { timeout: 3_000 }).then(() => true).catch(() => false);
    const retryTermTouchPoint = wrongPairReset && firstPair
      ? await tap(matchButtons.nth(firstPair.term.index), "retry term")
      : null;
    const retryMeaningTouchPoint = retryTermTouchPoint && firstPair
      ? await tap(matchButtons.nth(firstPair.meaning.index), "retry correct meaning")
      : null;
    const recoveryMatched = Boolean(retryMeaningTouchPoint) && await page.waitForFunction(({ key }) => {
      const buttons = Array.from(document.querySelectorAll("button[data-word-match-source-key]")).filter((button) => (
        button.getAttribute("data-word-match-source-key") === key
      ));
      return buttons.length === 2 && buttons.every((button) => button.getAttribute("data-word-match-matched") === "true");
    }, { key: firstPair?.sourceKey }, { timeout: 5_000 }).then(() => true).catch(() => false);
    const progressAfterRecovery = boardReady
      ? await page.locator('[data-game-header-item="progress"]').textContent()
      : null;
    const wrongPairTrace = await page.evaluate(() => window.__foxiesDeckWordMatchWrongPairTrace ?? []);
    const wrongPairClicks = wrongPairTrace.filter((event) => event.type === "click");
    const expectedClicks = [
      { sourceKey: firstPair?.sourceKey, side: "term" },
      { sourceKey: secondPair?.sourceKey, side: "meaning" },
      { sourceKey: firstPair?.sourceKey, side: "term" },
      { sourceKey: firstPair?.sourceKey, side: "meaning" },
    ];
    const trustedTouchSequence = wrongPairClicks.length === expectedClicks.length
      && wrongPairClicks.every((event, index) => event.trusted
        && event.sourceKey === expectedClicks[index]?.sourceKey
        && event.side === expectedClicks[index]?.side);
    await page.screenshot({ path: screenshotPath, fullPage: false });
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      classification: "wrong Word Match feedback, automatic reset, then successful retry; no level completion or live reward write",
      interactionMethod: "ADB InputManager taps for game navigation, launch and all four pair-card presses; DOM only reads state and trusted-event trace",
      route: await page.evaluate(() => `${location.pathname}${location.search}`),
      gamesNavigationTouchPoint,
      gamesRouteReached,
      selectedGame,
      gameSelectionTouchPoint,
      playTouchPoint,
      gameRouteReached,
      gameUiReady,
      launchCoverClosed,
      boardItems,
      pairCount: pairs.length,
      firstTermTouchPoint,
      firstTermSelected,
      wrongMeaningTouchPoint,
      wrongFeedbackVisible,
      progressBefore,
      progressAfterWrongPair,
      progressUnchangedAfterWrongPair: progressBefore === progressAfterWrongPair,
      wrongPairReset,
      retryTermTouchPoint,
      retryMeaningTouchPoint,
      recoveryMatched,
      progressAfterRecovery,
      recoveryAdvancedProgress: progressAfterRecovery !== progressAfterWrongPair,
      trustedTouchSequence,
      wrongPairTrace,
      gamePointsRequest,
      apiPaths,
      blockedUnmockedMutationPaths,
      failedRequests,
      pageErrors,
      screenshotPath: path.relative(root, screenshotPath),
      pass: gamesRouteReached && gamesRootVisible && selectedGame && gameRouteReached && gameUiReady && launchCoverClosed
        && boardItems.length === 8 && pairs.length === 4 && Boolean(firstPair && secondPair)
        && firstTermSelected && wrongFeedbackVisible && progressBefore === progressAfterWrongPair
        && wrongPairReset && recoveryMatched && progressAfterRecovery !== progressAfterWrongPair
        && trustedTouchSequence && gamePointsRequest === null
        && blockedUnmockedMutationPaths.length === 0 && failedRequests.length === 0 && pageErrors.length === 0,
    };
  } else if (requestedSurfaceTest === "word-match-complete-level-touch") {
    const gamesLink = page.locator('[data-mobile-main-nav] a[href$="/games"]');
    await gamesLink.waitFor({ state: "visible", timeout: 10_000 });
    const gamesLinkBox = await gamesLink.boundingBox();
    if (!gamesLinkBox) throw new Error("Games navigation item has no visible Android touch bounds.");
    const gamesNavigationTouchPoint = await dispatchAndroidTouchTap(
      page,
      gamesLinkBox.x + gamesLinkBox.width / 2,
      gamesLinkBox.y + gamesLinkBox.height / 2,
    );
    const gamesRouteReached = await page.waitForURL((url) => url.pathname === "/_vite-poc/games", { timeout: 20_000 })
      .then(() => true).catch(() => false);
    const gamesRoot = page.locator("[data-games-active]");
    const gamesRootVisible = gamesRouteReached
      && await gamesRoot.waitFor({ state: "visible", timeout: 15_000 }).then(() => true).catch(() => false);
    const selectionAnimationsSettled = gamesRootVisible && await page.waitForFunction(() => {
      const options = Array.from(document.querySelectorAll("[data-game-select]"));
      return options.length === 3 && options.every((option) => (
        option.getAnimations({ subtree: true }).every((animation) => animation.playState !== "running")
      ));
    }, undefined, { timeout: 8_000 }).then(() => true).catch(() => false);
    const gameOption = gamesRoot.locator('[data-game-select="wordMatch"]');
    const gameOptionBox = selectionAnimationsSettled ? await gameOption.boundingBox() : null;
    if (gamesRootVisible && !gameOptionBox) throw new Error("Word Match has no visible Android selection target.");
    let selectionPointerTrace = [];
    let gameSelectionTouchPoint = null;
    let selectedGame = false;
    if (gameOptionBox) {
      await gameOption.evaluate((element) => {
        window.__foxiesDeckWordMatchSelectionTrace = [];
        for (const type of ["pointerdown", "pointerup", "click"]) {
          element.addEventListener(type, () => window.__foxiesDeckWordMatchSelectionTrace.push(type), { capture: true });
        }
      });
      gameSelectionTouchPoint = await dispatchAndroidTouchTap(
        page,
        gameOptionBox.x + gameOptionBox.width / 2,
        gameOptionBox.y + gameOptionBox.height / 2,
      );
      selectedGame = await page.waitForFunction(() => (
        document.querySelector('[data-game-select="wordMatch"]')?.getAttribute("aria-pressed") === "true"
      ), undefined, { timeout: 10_000 }).then(() => true).catch(() => false);
      selectionPointerTrace = await page.evaluate(() => window.__foxiesDeckWordMatchSelectionTrace ?? []);
    }
    const playButton = selectedGame ? gamesRoot.locator('[data-game-launch="wordMatch"]') : null;
    const playButtonBox = playButton ? await playButton.boundingBox() : null;
    if (selectedGame && !playButtonBox) throw new Error("Word Match Play button has no visible Android touch target.");
    const playTouchPoint = playButtonBox
      ? await dispatchAndroidTouchTap(page, playButtonBox.x + playButtonBox.width / 2, playButtonBox.y + playButtonBox.height / 2)
      : null;
    const expectedGamePath = "/_vite-poc/games/word-match";
    const gameRouteReached = await page.waitForURL((url) => url.pathname === expectedGamePath, { timeout: 20_000 })
      .then(() => true).catch(() => false);
    const gameUiReady = gameRouteReached
      && await page.locator("[data-game-ui-ready]").waitFor({ state: "visible", timeout: 20_000 }).then(() => true).catch(() => false);
    const launchCoverClosed = gameUiReady
      && await page.locator("[data-game-launch-cover]").waitFor({ state: "hidden", timeout: 12_000 }).then(() => true).catch(() => false);
    const matchButtons = page.locator("button[data-word-match-source-key]");
    const boardReady = launchCoverClosed
      && await page.waitForFunction(() => document.querySelectorAll("button[data-word-match-source-key]").length === 8,
        undefined, { timeout: 10_000 }).then(() => true).catch(() => false);
    const boardItems = boardReady ? await matchButtons.evaluateAll((elements) => elements.map((element, index) => ({
      index,
      sourceKey: element.getAttribute("data-word-match-source-key"),
      side: element.getAttribute("data-word-match-side"),
      label: element.textContent?.trim() ?? "",
      rect: element.getBoundingClientRect().toJSON(),
    }))) : [];
    const pairsBySource = new Map();
    for (const item of boardItems) {
      if (typeof item.sourceKey !== "string" || !["term", "meaning"].includes(item.side ?? "")) continue;
      const pair = pairsBySource.get(item.sourceKey) ?? {};
      pair[item.side] = item;
      pairsBySource.set(item.sourceKey, pair);
    }
    const wordMatchPairs = [...pairsBySource.entries()]
      .map(([sourceKey, pair]) => ({ sourceKey, term: pair.term ?? null, meaning: pair.meaning ?? null }))
      .filter((pair) => pair.term && pair.meaning);
    const allPairIdsUnique = wordMatchPairs.length === 4 && new Set(wordMatchPairs.map((pair) => pair.sourceKey)).size === 4;
    const pairTargetsWithinDisplay = allPairIdsUnique && boardItems.every((item) => {
      const x = Math.round(gamesNavigationTouchPoint.usedOffset.x + (item.rect.x + item.rect.width / 2) * gamesNavigationTouchPoint.devicePixelRatio);
      const y = Math.round(gamesNavigationTouchPoint.usedOffset.y + (item.rect.y + item.rect.height / 2) * gamesNavigationTouchPoint.devicePixelRatio);
      return item.rect.width > 0 && item.rect.height > 0
        && x >= 0 && x < gamesNavigationTouchPoint.displaySize.width
        && y >= 0 && y < gamesNavigationTouchPoint.displaySize.height;
    });
    const pairTouchPoints = [];
    const pairTransitions = [];
    const progressTransitions = [];
    if (pairTargetsWithinDisplay) {
      await page.evaluate(() => {
        window.__foxiesDeckWordMatchTouchTrace = [];
        for (const type of ["pointerdown", "pointerup", "click"]) {
          document.addEventListener(type, (event) => {
            const button = event.target instanceof Element
              ? event.target.closest("button[data-word-match-source-key]")
              : null;
            if (button) window.__foxiesDeckWordMatchTouchTrace.push({
              type,
              sourceKey: button.getAttribute("data-word-match-source-key"),
              side: button.getAttribute("data-word-match-side"),
            });
          }, true);
        }
      });
      for (const [pairIndex, pair] of wordMatchPairs.entries()) {
        const previousProgress = await page.locator('[data-game-header-item="progress"]').textContent();
        const termButton = matchButtons.nth(pair.term.index);
        const meaningButton = matchButtons.nth(pair.meaning.index);
        for (const [side, button] of [["term", termButton], ["meaning", meaningButton]]) {
          const box = await button.boundingBox();
          if (!box) throw new Error(`Word Match ${side} card has no visible Android touch bounds.`);
          pairTouchPoints.push({ sourceKey: pair.sourceKey, side, point: await dispatchAndroidTouchTap(page, box.x + box.width / 2, box.y + box.height / 2) });
          const expectedSelected = side === "term";
          const finalMatch = pairIndex === wordMatchPairs.length - 1 && side === "meaning";
          const stateReached = await page.waitForFunction(({ key, cardSide, selected, finalPair }) => {
            if (finalPair && document.querySelector('[data-game-result-action="play"]')) return true;
            const card = Array.from(document.querySelectorAll("button[data-word-match-source-key]")).find((element) => (
              element.getAttribute("data-word-match-source-key") === key
                && element.getAttribute("data-word-match-side") === cardSide
            ));
            return card?.getAttribute(selected ? "data-word-match-selected" : "data-word-match-matched") === "true";
          }, { key: pair.sourceKey, cardSide: side, selected: expectedSelected, finalPair: finalMatch }, {
            timeout: finalMatch ? 10_000 : 5_000,
          }).then(() => true).catch(() => false);
          pairTransitions.push({ sourceKey: pair.sourceKey, side, stateReached });
          if (!stateReached) break;
          if (pairIndex === wordMatchPairs.length - 1 && side === "term") {
            await page.evaluate(() => {
              const startedAt = performance.now();
              let lastSampleAt = -Infinity;
              window.__foxiesDeckWordMatchRewardDisplayTrace = [];
              const sample = (now) => {
                if (now - lastSampleAt >= 50) {
                  const rewardDisplays = document.querySelector("[data-game-result-reward-displays]");
                  const score = rewardDisplays?.querySelector("[data-main-points-display]");
                  window.__foxiesDeckWordMatchRewardDisplayTrace.push({
                    elapsedMs: Math.round(now - startedAt),
                    opacity: rewardDisplays ? Number.parseFloat(getComputedStyle(rewardDisplays).opacity) : null,
                    pointsText: score?.textContent?.trim() ?? null,
                    resultVisible: Boolean(document.querySelector('[data-game-result-action="play"]')),
                  });
                  lastSampleAt = now;
                }
                if (now - startedAt < 12_000) window.requestAnimationFrame(sample);
              };
              window.requestAnimationFrame(sample);
            });
          }
        }
        if (pairTransitions.slice(-2).some((transition) => !transition.stateReached)) break;
        const advanced = await page.waitForFunction(({ previous, finalPair }) => {
          if (finalPair) return Boolean(document.querySelector('[data-game-result-action="play"]'))
            || (document.querySelector('[data-game-header-item="progress"]')?.textContent?.trim() ?? null) !== previous;
          return (document.querySelector('[data-game-header-item="progress"]')?.textContent?.trim() ?? null) !== previous;
        }, { previous: previousProgress, finalPair: pair.sourceKey === wordMatchPairs.at(-1)?.sourceKey }, { timeout: 8_000 })
          .then(() => true).catch(() => false);
        const currentProgress = await page.locator('[data-game-header-item="progress"]').textContent().catch(() => null);
        progressTransitions.push({ sourceKey: pair.sourceKey, previousProgress, currentProgress, advanced });
        if (!advanced) break;
      }
    }
    const levelComplete = await page.locator('[data-game-result-action="play"]')
      .waitFor({ state: "visible", timeout: 10_000 }).then(() => true).catch(() => false);
    const pointsRewardAnimationReachedTen = levelComplete
      && await page.waitForFunction(() => (window.__foxiesDeckWordMatchRewardDisplayTrace ?? []).some((sample) => (
        sample.opacity >= 0.95 && sample.pointsText === "10" && sample.resultVisible
      )), undefined, { timeout: 8_000 }).then(() => true).catch(() => false);
    const rewardDisplayTrace = await page.evaluate(() => window.__foxiesDeckWordMatchRewardDisplayTrace ?? []);
    const wordMatchTouchTrace = await page.evaluate(() => window.__foxiesDeckWordMatchTouchTrace ?? []);
    const localGameProgress = await page.evaluate(() => {
      try {
        return JSON.parse(localStorage.getItem("foxiesdeck:games:progress") ?? "null")?.state?.progress?.wordMatch ?? null;
      } catch {
        return null;
      }
    });
    const syntheticProfile = await page.evaluate((cacheKey) => {
      try {
        return JSON.parse(localStorage.getItem(cacheKey) ?? "null")?.profile ?? null;
      } catch {
        return null;
      }
    }, profileCacheKey);
    await page.screenshot({ path: screenshotPath, fullPage: false });
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      classification: "Word Match full level using four deterministic source-key pairs and eight trusted Android taps; local progress and reward reconciled through mocked v1 API",
      interactionMethod: "ADB InputManager taps for navigation, game selection, launch, and each match item; DOM data attributes only identify randomized card pairs and observe state",
      route: await page.evaluate(() => `${location.pathname}${location.search}`),
      gamesNavigationTouchPoint,
      gamesRouteReached,
      gamesRootVisible,
      selectionAnimationsSettled,
      gameSelectionTouchPoint,
      selectionPointerTrace,
      selectedGame,
      playTouchPoint,
      gameRouteReached,
      gameUiReady,
      launchCoverClosed,
      boardReady,
      boardItems: boardItems.map(({ sourceKey, side, label, rect }) => ({ sourceKey, side, label, rect })),
      wordMatchPairs: wordMatchPairs.map(({ sourceKey, term, meaning }) => ({ sourceKey, term: term?.label ?? null, meaning: meaning?.label ?? null })),
      allPairIdsUnique,
      pairTargetsWithinDisplay,
      pairTouchPoints,
      pairTransitions,
      progressTransitions,
      wordMatchTouchTrace,
      levelComplete,
      pointsRewardAnimationReachedTen,
      rewardDisplayTrace,
      gamePointsRequest,
      gamePointsResult,
      localGameProgress,
      syntheticGamePoints: syntheticProfile?.gamePoints ?? null,
      pageErrors,
      apiPaths,
      apiResponses,
      failedRequests,
      blockedUnmockedMutationPaths,
      screenshotPath: path.relative(root, screenshotPath),
      pass: gamesRouteReached && gamesRootVisible && selectionAnimationsSettled
        && selectionPointerTrace.includes("pointerdown") && selectionPointerTrace.includes("pointerup")
        && selectionPointerTrace.includes("click") && selectedGame && Boolean(playTouchPoint)
        && gameRouteReached && gameUiReady && launchCoverClosed && boardReady && allPairIdsUnique
        && pairTargetsWithinDisplay && pairTouchPoints.length === 8 && pairTransitions.length === 8
        && pairTransitions.every((transition) => transition.stateReached)
        && progressTransitions.length === 4 && progressTransitions.every((transition) => transition.advanced)
        && wordMatchTouchTrace.filter((event) => event.type === "click").length === 8
        && levelComplete && pointsRewardAnimationReachedTen
        && gamePointsRequest?.operation === "game_points" && gamePointsRequest?.level === 1
        && gamePointsResult?.status === "success"
        && localGameProgress?.currentLevel === 2 && localGameProgress?.bestLevel === 1
        && localGameProgress?.totalPoints === 10 && syntheticProfile?.gamePoints === 10
        && blockedUnmockedMutationPaths.length === 0 && failedRequests.length === 0 && pageErrors.length === 0,
    };
  } else if (requestedSurfaceTest === "word-challenge-answer-touch") {
    const gamesLink = page.locator('[data-mobile-main-nav] a[href$="/games"]');
    await gamesLink.waitFor({ state: "visible", timeout: 10_000 });
    const gamesLinkBox = await gamesLink.boundingBox();
    if (!gamesLinkBox) throw new Error("Games navigation item has no visible Android touch bounds.");
    const gamesNavigationTouchPoint = await dispatchAndroidTouchTap(
      page,
      gamesLinkBox.x + gamesLinkBox.width / 2,
      gamesLinkBox.y + gamesLinkBox.height / 2,
    );
    const gamesRouteReached = await page.waitForURL((url) => url.pathname === "/_vite-poc/games", { timeout: 20_000 })
      .then(() => true).catch(() => false);
    const gamesRoot = page.locator("[data-games-active]");
    const gamesRootVisible = gamesRouteReached && await gamesRoot.waitFor({ state: "visible", timeout: 15_000 }).then(() => true).catch(() => false);
    const gameOption = gamesRoot.locator('[data-game-select="wordChallenge"]');
    const gameOptionBox = gamesRootVisible ? await gameOption.boundingBox() : null;
    if (gamesRootVisible && !gameOptionBox) throw new Error("Word Challenge has no visible Android selection target.");
    let selectionTouchTrace = [];
    let gameSelectionTouchPoint = null;
    let selectedGame = false;
    if (gameOptionBox) {
      await gameOption.evaluate((element) => {
        window.__foxiesDeckWordChallengeSelectionTrace = [];
        for (const type of ["pointerdown", "pointerup", "click"]) {
          element.addEventListener(type, () => window.__foxiesDeckWordChallengeSelectionTrace.push(type), { capture: true });
        }
      });
      gameSelectionTouchPoint = await dispatchAndroidTouchTap(page, gameOptionBox.x + gameOptionBox.width / 2, gameOptionBox.y + gameOptionBox.height / 2);
      selectedGame = await page.waitForFunction(() => document.querySelector('[data-game-select="wordChallenge"]')?.getAttribute("aria-pressed") === "true",
        undefined, { timeout: 10_000 }).then(() => true).catch(() => false);
      selectionTouchTrace = await page.evaluate(() => window.__foxiesDeckWordChallengeSelectionTrace ?? []);
    }
    const playButton = selectedGame ? gamesRoot.locator('[data-game-launch="wordChallenge"]') : null;
    const playButtonBox = playButton ? await playButton.boundingBox() : null;
    if (selectedGame && !playButtonBox) throw new Error("Word Challenge Play button has no visible Android touch target.");
    const playTouchPoint = playButtonBox
      ? await dispatchAndroidTouchTap(page, playButtonBox.x + playButtonBox.width / 2, playButtonBox.y + playButtonBox.height / 2)
      : null;
    const expectedGamePath = "/_vite-poc/games/word-challenge";
    const gameRouteReached = await page.waitForURL((url) => url.pathname === expectedGamePath, { timeout: 20_000 })
      .then(() => true).catch(() => false);
    const gameRoot = page.locator("[data-game-ui-ready]");
    const gameUiReady = gameRouteReached && await gameRoot.waitFor({ state: "visible", timeout: 20_000 }).then(() => true).catch(() => false);
    const launchCover = page.locator("[data-game-launch-cover]");
    const launchCoverClosed = gameUiReady && await launchCover.waitFor({ state: "hidden", timeout: 12_000 }).then(() => true).catch(() => false);
    const question = page.getByRole("button", { name: "Wrong", exact: true });
    const questionReady = launchCoverClosed && await question.waitFor({ state: "visible", timeout: 10_000 }).then(() => true).catch(() => false);
    let initialProgress = null;
    let answerTouchPoint = null;
    let answerPointerTrace = [];
    let progressChanged = false;
    let failureResultVisible = false;
    if (questionReady) {
      initialProgress = await page.locator('[data-game-header-item="progress"]').textContent().catch(() => null);
      const questionContainer = page.locator("[data-game-ui-ready]");
      await question.evaluate((element) => {
        window.__foxiesDeckWordChallengeAnswerTrace = [];
        for (const type of ["pointerdown", "pointerup", "click"]) {
          element.addEventListener(type, () => window.__foxiesDeckWordChallengeAnswerTrace.push(type), { capture: true });
        }
      });
      const answerBox = await question.boundingBox();
      if (!answerBox) throw new Error("Word Challenge answer has no visible Android touch bounds.");
      answerTouchPoint = await dispatchAndroidTouchTap(page, answerBox.x + answerBox.width / 2, answerBox.y + answerBox.height / 2);
      failureResultVisible = await page.locator('[data-game-result-action="replay"]').waitFor({ state: "visible", timeout: 5_000 })
        .then(() => true).catch(() => false);
      if (!failureResultVisible) {
        progressChanged = await page.waitForFunction((previous) => {
          const value = document.querySelector('[data-game-header-item="progress"]')?.textContent?.trim() ?? null;
          return Boolean(value && value !== previous);
        }, initialProgress, { timeout: 5_000 }).then(() => true).catch(() => false);
      }
      answerPointerTrace = await page.evaluate(() => window.__foxiesDeckWordChallengeAnswerTrace ?? []);
      await questionContainer.waitFor({ state: "visible", timeout: 2_000 }).catch(() => undefined);
    }
    await page.screenshot({ path: screenshotPath, fullPage: false });
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      classification: "Word Challenge route, launch sequence, and one answer touch; no level completion or rewards",
      interactionMethod: "ADB InputManager navigation, game selection, launch and answer taps; DOM used only for locating controls and observing state",
      route: await page.evaluate(() => `${location.pathname}${location.search}`),
      landingVisible,
      gamesNavigationTouchPoint,
      gamesRouteReached,
      gamesRootVisible,
      gameSelectionTouchPoint,
      selectionTouchTrace,
      selectedGame,
      playTouchPoint,
      gameRouteReached,
      gameUiReady,
      launchCoverClosed,
      questionReady,
      initialProgress,
      answerTouchPoint,
      answerPointerTrace,
      progressChanged,
      failureResultVisible,
      pageErrors,
      screenshotPath: path.relative(root, screenshotPath),
      pass: landingVisible && gamesRouteReached && gamesRootVisible && selectedGame
        && selectionTouchTrace.includes("pointerdown") && selectionTouchTrace.includes("pointerup")
        && selectionTouchTrace.includes("click") && Boolean(playTouchPoint) && gameRouteReached
        && gameUiReady && launchCoverClosed && questionReady && Boolean(answerTouchPoint)
        && answerPointerTrace.includes("pointerdown") && answerPointerTrace.includes("pointerup")
        && answerPointerTrace.includes("click") && (progressChanged || failureResultVisible) && pageErrors.length === 0,
    };
  } else if (requestedSurfaceTest === "games-launch-touch") {
    const gamesLink = page.locator('[data-mobile-main-nav] a[href$="/games"]');
    await gamesLink.waitFor({ state: "visible", timeout: 10_000 });
    const gamesLinkBox = await gamesLink.boundingBox();
    if (!gamesLinkBox) throw new Error("Games navigation item has no visible Android touch target.");
    const gamesNavigationTouchPoint = await dispatchAndroidTouchTap(
      page,
      gamesLinkBox.x + gamesLinkBox.width / 2,
      gamesLinkBox.y + gamesLinkBox.height / 2,
    );
    const gamesRouteReached = await page.waitForURL((url) => url.pathname === "/_vite-poc/games", { timeout: 20_000 })
      .then(() => true)
      .catch(() => false);
    const gamesRoot = page.locator("[data-games-active]");
    const gamesRootVisible = gamesRouteReached
      && await gamesRoot.waitFor({ state: "visible", timeout: 15_000 }).then(() => true).catch(() => false);
    const initiallySelectedGame = gamesRootVisible
      ? await gamesRoot.locator('[data-game-select][aria-pressed="true"]').getAttribute("data-game-select")
      : null;
    const targetGame = initiallySelectedGame === "memory" ? "wordChallenge" : "memory";
    const gameOption = gamesRoot.locator(`[data-game-select="${targetGame}"]`);
    const gameOptionBox = gamesRootVisible ? await gameOption.boundingBox() : null;
    if (gamesRootVisible && !gameOptionBox) throw new Error(`${targetGame} has no visible Android touch target.`);
    const gameOptionHitTest = gameOptionBox ? await gameOption.evaluate((element) => {
      window.__foxiesDeckGameSelectionTouchTrace = [];
      for (const type of ["pointerdown", "pointerup", "click"]) {
        element.addEventListener(type, () => window.__foxiesDeckGameSelectionTouchTrace.push(type), { capture: true });
      }
      const rect = element.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return {
        rect: rect.toJSON(),
        hitTag: hit?.tagName ?? null,
        hitIsGameOption: hit === element || Boolean(hit?.closest("[data-game-select]") === element),
      };
    }) : null;
    const gameSelectionTouchPoint = gameOptionBox
      ? await dispatchAndroidTouchTap(page, gameOptionBox.x + gameOptionBox.width / 2, gameOptionBox.y + gameOptionBox.height / 2)
      : null;
    const selectedGame = gameOptionBox
      ? await page.waitForFunction((gameName) => {
        const selected = document.querySelector(`[data-game-select="${gameName}"]`);
        return selected?.getAttribute("aria-pressed") === "true" ? gameName : null;
      }, targetGame, { timeout: 10_000 }).then((handle) => handle.jsonValue()).catch(() => null)
      : null;
    const playButtonGame = selectedGame
      ? await gamesRoot.locator("[data-game-launch]").getAttribute("data-game-launch")
      : null;
    const playButton = selectedGame ? gamesRoot.locator(`[data-game-launch="${targetGame}"]`) : null;
    const playButtonBox = playButton ? await playButton.boundingBox() : null;
    if (selectedGame && !playButtonBox) throw new Error("Selected game's Play button has no visible Android touch target.");
    const playTouchPoint = playButtonBox
      ? await dispatchAndroidTouchTap(page, playButtonBox.x + playButtonBox.width / 2, playButtonBox.y + playButtonBox.height / 2)
      : null;
    const launchCover = page.locator("[data-game-launch-cover]");
    const launchCoverOpened = playButtonBox
      && await launchCover.waitFor({ state: "visible", timeout: 10_000 }).then(() => true).catch(() => false);
    const expectedGamePath = targetGame === "memory"
      ? "/_vite-poc/games/memory"
      : targetGame === "wordChallenge"
        ? "/_vite-poc/games/word-challenge"
        : "/_vite-poc/games/word-match";
    const gameRouteReached = await page.waitForURL((url) => url.pathname === expectedGamePath, { timeout: 15_000 })
      .then(() => true)
      .catch(() => false);
    const gameUiReady = gameRouteReached
      && await page.locator("[data-game-ui-ready]").waitFor({ state: "visible", timeout: 20_000 }).then(() => true).catch(() => false);
    const launchCoverClosed = launchCoverOpened
      && await launchCover.waitFor({ state: "hidden", timeout: 10_000 }).then(() => true).catch(() => false);
    const gameUiScreenshotCaptured = gameUiReady
      && await page.screenshot({ path: screenshotPath, fullPage: false, timeout: 5_000 }).then(() => true).catch(() => false);
    const selectionTouchTrace = await page.evaluate(() => window.__foxiesDeckGameSelectionTouchTrace ?? []);
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      classification: "isolated game selection and launch transition using Android input; gameplay and rewards are not exercised",
      interactionMethod: "adb shell input tap through Android InputManager; DOM used only to locate controls and observe state",
      route: await page.evaluate(() => `${location.pathname}${location.search}`),
      landingVisible,
      gamesNavigationTouchPoint,
      gamesRouteReached,
      gamesRootVisible,
      initiallySelectedGame,
      targetGame,
      gameOptionHitTest,
      gameSelectionTouchPoint,
      selectionTouchTrace,
      selectedGame,
      playButtonGame,
      playTouchPoint,
      launchCoverOpened,
      expectedGamePath,
      gameRouteReached,
      gameUiReady,
      launchCoverClosed,
      gameUiScreenshotCaptured,
      screenshotPath: gameUiScreenshotCaptured ? path.relative(root, screenshotPath) : null,
      pageErrors,
      apiPaths,
      apiResponses,
      failedRequests,
      pass: landingVisible && gamesRouteReached && gamesRootVisible
        && Boolean(initiallySelectedGame) && Boolean(gameOptionHitTest?.hitIsGameOption)
        && selectionTouchTrace.includes("pointerdown") && selectionTouchTrace.includes("pointerup")
        && selectionTouchTrace.includes("click") && selectedGame === targetGame
        && playButtonGame === targetGame && Boolean(playTouchPoint) && launchCoverOpened
        && gameRouteReached && gameUiReady && launchCoverClosed && gameUiScreenshotCaptured && pageErrors.length === 0,
    };
  } else if (requestedSurfaceTest === "daily-streak-calendar-touch") {
    const trigger = page.locator("[data-mobile-day-streak-action]");
    await trigger.waitFor({ state: "visible", timeout: 10_000 });
    const triggerBox = await trigger.boundingBox();
    if (!triggerBox) throw new Error("Daily streak action has no visible Android touch bounds.");
    const openTouchPoint = await dispatchAndroidTouchTap(
      page,
      triggerBox.x + triggerBox.width / 2,
      triggerBox.y + triggerBox.height / 2,
    );
    const overlay = page.locator("[data-mobile-day-streak-menu]");
    const opened = await overlay.waitFor({ state: "visible", timeout: 15_000 }).then(() => true).catch(() => false);
    const contentReadySignal = opened && await page.waitForFunction(() => (
      document.querySelector("[data-mobile-day-streak-menu]")?.getAttribute("data-day-streak-content-ready") === "true"
    ), undefined, { timeout: 10_000 }).then(() => true).catch(() => false);
    const weekView = overlay.locator("[data-day-streak-week-view]");
    const weekViewVisible = opened && await weekView.waitFor({ state: "visible", timeout: 15_000 })
      .then(() => true).catch(() => false);
    const contentReady = contentReadySignal || weekViewVisible;
    const streakValue = weekViewVisible
      ? await overlay.locator("[data-day-streak-current-streak]").textContent().catch(() => null)
      : null;
    await page.evaluate(() => {
      window.__foxiesDeckDailyStreakCalendarTrace = [];
      for (const type of ["pointerdown", "pointerup", "click"]) {
        document.addEventListener(type, (event) => {
          const element = event.target instanceof Element ? event.target.closest(
            "[data-mobile-day-streak-menu] [data-day-streak-calendar], [data-day-streak-calendar-view] button, [data-day-streak-close]",
          ) : null;
          if (!element) return;
          window.__foxiesDeckDailyStreakCalendarTrace.push({
            type,
            trusted: event.isTrusted,
            action: element.hasAttribute("data-day-streak-calendar")
              ? (element.textContent?.trim().toLowerCase().includes("back") ? "week" : "calendar")
              : element.getAttribute("aria-label") || "close",
          });
        }, true);
      }
    });
    const calendarButton = overlay.locator("[data-day-streak-calendar]");
    const calendarButtonBox = weekViewVisible ? await calendarButton.boundingBox() : null;
    if (weekViewVisible && !calendarButtonBox) throw new Error("Streak calendar button has no Android touch bounds.");
    const calendarTouchPoint = calendarButtonBox
      ? await dispatchAndroidTouchTap(page, calendarButtonBox.x + calendarButtonBox.width / 2, calendarButtonBox.y + calendarButtonBox.height / 2)
      : null;
    const calendarView = page.locator("[data-day-streak-calendar-view]");
    const calendarOpened = Boolean(calendarTouchPoint)
      && await calendarView.waitFor({ state: "visible", timeout: 8_000 }).then(() => true).catch(() => false);
    const calendarAnimationsSettled = calendarOpened && await page.waitForFunction(() => {
      const view = document.querySelector("[data-day-streak-calendar-view]");
      return Boolean(view) && view.getAnimations({ subtree: true }).every((animation) => animation.playState !== "running");
    }, undefined, { timeout: 8_000 }).then(() => true).catch(() => false);
    const initialMonth = calendarAnimationsSettled
      ? await calendarView.locator("h1").textContent().then((value) => value?.trim() ?? null)
      : null;
    const nextButton = calendarView.getByRole("button", { name: "Next month", exact: true });
    const nextButtonBox = initialMonth ? await nextButton.boundingBox() : null;
    if (initialMonth && !nextButtonBox) throw new Error("Next-month control has no Android touch bounds.");
    const nextMonthTouchPoint = nextButtonBox
      ? await dispatchAndroidTouchTap(page, nextButtonBox.x + nextButtonBox.width / 2, nextButtonBox.y + nextButtonBox.height / 2)
      : null;
    const nextMonth = nextMonthTouchPoint && await page.waitForFunction((previous) => {
      const value = document.querySelector("[data-day-streak-calendar-view] h1")?.textContent?.trim() ?? null;
      return value && value !== previous ? value : null;
    }, initialMonth, { timeout: 5_000 }).then((handle) => handle.jsonValue()).catch(() => null);
    const previousButton = calendarView.getByRole("button", { name: "Previous month", exact: true });
    const previousButtonBox = nextMonth ? await previousButton.boundingBox() : null;
    if (nextMonth && !previousButtonBox) throw new Error("Previous-month control has no Android touch bounds.");
    const previousMonthTouchPoint = previousButtonBox
      ? await dispatchAndroidTouchTap(page, previousButtonBox.x + previousButtonBox.width / 2, previousButtonBox.y + previousButtonBox.height / 2)
      : null;
    const returnedToInitialMonth = Boolean(previousMonthTouchPoint) && await page.waitForFunction((expected) => (
      document.querySelector("[data-day-streak-calendar-view] h1")?.textContent?.trim() === expected
    ), initialMonth, { timeout: 5_000 }).then(() => true).catch(() => false);
    const calendarDayCount = calendarOpened ? await calendarView.locator("div.grid-cols-7 > div > span").count() : 0;
    const calendarScreenshotPath = screenshotPath.replace(/\.png$/u, "-calendar.png");
    if (calendarOpened) await page.screenshot({ path: calendarScreenshotPath, fullPage: false });
    const weekViewButton = overlay.locator("[data-day-streak-calendar]");
    const weekViewButtonBox = returnedToInitialMonth ? await weekViewButton.boundingBox() : null;
    const weekViewTouchPoint = weekViewButtonBox
      ? await dispatchAndroidTouchTap(page, weekViewButtonBox.x + weekViewButtonBox.width / 2, weekViewButtonBox.y + weekViewButtonBox.height / 2)
      : null;
    const returnedToWeekView = Boolean(weekViewTouchPoint)
      && await page.locator("[data-day-streak-calendar-view]").waitFor({ state: "hidden", timeout: 8_000 }).then(() => true).catch(() => false)
      && await weekView.waitFor({ state: "visible", timeout: 5_000 }).then(() => true).catch(() => false);
    const closeButton = overlay.locator("[data-day-streak-close]");
    const closeButtonBox = returnedToWeekView ? await closeButton.boundingBox() : null;
    const closeTouchPoint = closeButtonBox
      ? await dispatchAndroidTouchTap(page, closeButtonBox.x + closeButtonBox.width / 2, closeButtonBox.y + closeButtonBox.height / 2)
      : null;
    const closed = Boolean(closeTouchPoint)
      && await overlay.waitFor({ state: "hidden", timeout: 8_000 }).then(() => true).catch(() => false);
    const calendarTouchTrace = await page.evaluate(() => window.__foxiesDeckDailyStreakCalendarTrace ?? []);
    await page.screenshot({ path: screenshotPath, fullPage: false });
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      classification: "daily streak calendar month navigation and return-to-week flow; no streak mutation or live backend write",
      interactionMethod: "ADB InputManager taps for opening, calendar/month/week controls and close; DOM only identifies visible controls and reads UI state",
      route: await page.evaluate(() => `${location.pathname}${location.search}`),
      landingVisible,
      openTouchPoint,
      opened,
      contentReady,
      contentReadySignal,
      weekViewVisible,
      streakValue,
      calendarTouchPoint,
      calendarOpened,
      calendarAnimationsSettled,
      initialMonth,
      nextMonthTouchPoint,
      nextMonth,
      previousMonthTouchPoint,
      returnedToInitialMonth,
      calendarDayCount,
      calendarScreenshotPath: calendarOpened ? path.relative(root, calendarScreenshotPath) : null,
      weekViewTouchPoint,
      returnedToWeekView,
      closeTouchPoint,
      closed,
      calendarTouchTrace,
      pageErrors,
      apiPaths,
      apiResponses,
      failedRequests,
      blockedUnmockedMutationPaths,
      screenshotPath: path.relative(root, screenshotPath),
      pass: landingVisible && Boolean(openTouchPoint) && opened && contentReady && weekViewVisible
        && Boolean(calendarTouchPoint) && calendarOpened && calendarAnimationsSettled
        && Boolean(initialMonth) && Boolean(nextMonth) && nextMonth !== initialMonth
        && Boolean(previousMonthTouchPoint) && returnedToInitialMonth
        && calendarDayCount >= 28 && Boolean(weekViewTouchPoint) && returnedToWeekView
        && Boolean(closeTouchPoint) && closed
        && ["calendar", "Next month", "Previous month", "week", "close"].every((action) => (
          calendarTouchTrace.some((event) => event.type === "click" && event.trusted === true && event.action === action)
        ))
        && blockedUnmockedMutationPaths.length === 0 && failedRequests.length === 0 && pageErrors.length === 0,
    };
  } else if (requestedSurfaceTest === "leaderboard-consent-touch") {
    const touchTrace = [];
    await page.evaluate(() => {
      window.__foxiesDeckLeaderboardConsentTrace = [];
      const selector = [
        '[data-tutorial-target="leaderboard"]',
        '[data-leaderboard-list] button',
        '[role="dialog"][aria-labelledby] button',
        '[data-route-transition-navigation] button[aria-label="Back"]',
      ].join(",");
      for (const type of ["pointerdown", "pointerup", "click"]) {
        document.addEventListener(type, (event) => {
          const element = event.target instanceof Element ? event.target.closest(selector) : null;
          if (!element) return;
          const action = element.matches('[data-tutorial-target="leaderboard"]')
            ? "open"
            : element.matches('[data-route-transition-navigation] button[aria-label="Back"]')
              ? "back"
              : element.textContent?.trim().replace(/\s+/gu, " ") ?? "";
          window.__foxiesDeckLeaderboardConsentTrace.push({ type, trusted: event.isTrusted, action });
        }, true);
      }
    });
    const tap = async (locator, action) => {
      await locator.waitFor({ state: "visible", timeout: 10_000 });
      const box = await locator.boundingBox();
      if (!box) throw new Error(`Leaderboard ${action} control has no visible Android touch bounds.`);
      return dispatchAndroidTouchTap(page, box.x + box.width / 2, box.y + box.height / 2);
    };
    const trigger = page.locator('[data-tutorial-target="leaderboard"]');
    const openTouchPoint = await tap(trigger, "open");
    const overlay = page.locator("[data-leaderboard-overlay]");
    const opened = await overlay.waitFor({ state: "visible", timeout: 10_000 }).then(() => true).catch(() => false);
    const overlaySettled = opened && await page.waitForFunction(() => {
      const element = document.querySelector("[data-leaderboard-overlay]");
      return element?.getAttribute("data-state") === "open"
        && element.getAnimations({ subtree: true }).every((animation) => animation.playState !== "running");
    }, undefined, { timeout: 8_000 }).then(() => true).catch(() => false);
    const list = overlay.locator("[data-leaderboard-list]");
    const listLoaded = overlaySettled && await page.waitForFunction(() => (
      document.querySelector("[data-leaderboard-overlay] [data-leaderboard-list]")?.getAttribute("data-state") === "loaded"
    ), undefined, { timeout: 10_000 }).then(() => true).catch(() => false);
    const lockedStateVisible = listLoaded
      && await list.getByText("Leaderboard is off", { exact: true }).waitFor({ state: "visible", timeout: 5_000 }).then(() => true).catch(() => false);
    const allowButton = list.getByRole("button", { name: "Allow", exact: true });
    const consentOpenTouchPoint = lockedStateVisible ? await tap(allowButton, "open-consent") : null;
    const readConsentDom = () => page.evaluate(() => {
      const visibleConsentDialog = [...document.querySelectorAll('[role="dialog"][aria-labelledby]')]
        .find((element) => {
          const style = getComputedStyle(element);
          const rect = element.getBoundingClientRect();
          return style.visibility === "visible" && Number(style.opacity) > 0 && rect.width > 0 && rect.height > 0;
        });
      const headingId = visibleConsentDialog?.getAttribute("aria-labelledby");
      const heading = headingId ? document.getElementById(headingId) : null;
      const describe = (element) => {
        if (!(element instanceof HTMLElement)) return null;
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return {
          tagName: element.tagName,
          id: element.id || null,
          role: element.getAttribute("role"),
          ariaHidden: element.getAttribute("aria-hidden"),
          className: typeof element.className === "string" ? element.className : null,
          text: element.innerText?.trim().slice(0, 180) ?? null,
          display: style.display,
          visibility: style.visibility,
          opacity: style.opacity,
          rect: { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) },
        };
      };
      return {
        heading: describe(heading),
        roleDialogs: [...document.querySelectorAll('[role="dialog"]')].slice(-5).map(describe),
        consentApiRequests: performance.getEntriesByType("resource")
          .filter((entry) => entry.name.includes("/leaderboard/consent"))
          .map((entry) => entry.name),
      };
    });
    const consentDomImmediatelyAfterTap = consentOpenTouchPoint ? await readConsentDom() : null;
    const consentDialog = page.getByRole("dialog", { name: "Join the leaderboard?", exact: true });
    const consentHeading = consentDialog.locator("h2");
    const consentDialogOpened = Boolean(consentOpenTouchPoint)
      && await consentHeading.waitFor({ state: "visible", timeout: 8_000 }).then(() => true).catch(() => false);
    const consentDomAfterWait = consentOpenTouchPoint ? await readConsentDom() : null;
    const consentDescriptionVisible = consentDialogOpened && await consentDialog.getByText(
      "If you join, your display name and score will appear publicly on the leaderboard.",
      { exact: true },
    ).isVisible().catch(() => false);
    const consentScreenshotPath = screenshotPath.replace(/\.png$/u, "-consent.png");
    if (consentDialogOpened) await page.screenshot({ path: consentScreenshotPath, fullPage: false });
    const cancelButton = consentDialog.getByRole("button", { name: "Not now", exact: true });
    const cancelTouchPoint = consentDialogOpened ? await tap(cancelButton, "cancel-consent") : null;
    const consentCancelled = Boolean(cancelTouchPoint)
      && await consentDialog.waitFor({ state: "hidden", timeout: 8_000 }).then(() => true).catch(() => false)
      && leaderboardConsentRequest === null;
    const reopenConsentTouchPoint = consentCancelled ? await tap(allowButton, "reopen-consent") : null;
    const reopenedConsent = Boolean(reopenConsentTouchPoint)
      && await consentDialog.waitFor({ state: "visible", timeout: 8_000 }).then(() => true).catch(() => false);
    const confirmButton = consentDialog.getByRole("button", { name: "Join leaderboard", exact: true });
    const confirmTouchPoint = reopenedConsent ? await tap(confirmButton, "confirm-consent") : null;
    const consentSaved = Boolean(confirmTouchPoint)
      && await page.waitForFunction((expectedUserId) => (
        document.querySelector(`[data-leaderboard-entry-key="${expectedUserId}"]`) !== null
        && document.querySelector('[data-leaderboard-list]')?.getAttribute("data-state") === "loaded"
      ), userId, { timeout: 10_000 }).then(() => true).catch(() => false)
      && leaderboardConsentRequest?.enabled === true
      && profile.leaderboardVisible === true;
    const visibleViewerName = consentSaved
      ? await overlay.locator(`[data-leaderboard-entry-key="${userId}"]`).textContent().then((value) => value?.trim() ?? null)
      : null;
    const backButton = page.locator('[data-route-transition-navigation] button[aria-label="Back"]');
    const backTouchPoint = consentSaved ? await tap(backButton, "back") : null;
    const overlayClosedByBack = Boolean(backTouchPoint)
      && await overlay.waitFor({ state: "hidden", timeout: 8_000 }).then(() => true).catch(() => false);
    const leaderboardConsentTrace = await page.evaluate(() => window.__foxiesDeckLeaderboardConsentTrace ?? []);
    touchTrace.push(...leaderboardConsentTrace);
    await page.screenshot({ path: screenshotPath, fullPage: false });
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      classification: "leaderboard overlay, public-display consent disclosure, cancel-without-write, synthetic consent save and viewer row refresh",
      interactionMethod: "ADB InputManager taps for leaderboard entry, allow, cancel, reopen, confirm and navbar back; DOM only identifies visible controls and reads state",
      route: await page.evaluate(() => `${location.pathname}${location.search}`),
      landingVisible,
      openTouchPoint,
      opened,
      overlaySettled,
      listLoaded,
      lockedStateVisible,
      consentOpenTouchPoint,
      consentDialogOpened,
      consentDomImmediatelyAfterTap,
      consentDomAfterWait,
      consentDescriptionVisible,
      consentScreenshotPath: consentDialogOpened ? path.relative(root, consentScreenshotPath) : null,
      cancelTouchPoint,
      consentCancelled,
      reopenConsentTouchPoint,
      reopenedConsent,
      confirmTouchPoint,
      consentSaved,
      leaderboardConsentRequest,
      syntheticLeaderboardVisible: profile.leaderboardVisible,
      visibleViewerName,
      backTouchPoint,
      overlayClosedByBack,
      leaderboardConsentTrace: touchTrace,
      leaderboardApiResponses: apiResponses.filter((item) => item.path.endsWith("/leaderboard") || item.path.endsWith("/leaderboard/consent")),
      pageErrors,
      apiPaths,
      apiResponses,
      failedRequests,
      blockedUnmockedMutationPaths,
      screenshotPath: path.relative(root, screenshotPath),
      pass: landingVisible && Boolean(openTouchPoint) && opened && overlaySettled && listLoaded
        && lockedStateVisible && Boolean(consentOpenTouchPoint) && consentDialogOpened && consentDescriptionVisible
        && Boolean(cancelTouchPoint) && consentCancelled && Boolean(reopenConsentTouchPoint) && reopenedConsent
        && Boolean(confirmTouchPoint) && consentSaved && visibleViewerName?.includes(profile.displayName)
        && Boolean(backTouchPoint) && overlayClosedByBack
        && ["open", "Allow", "Not now", "Allow", "Join leaderboard", "back"].every((action) => (
          touchTrace.some((event) => event.type === "click" && event.trusted === true && event.action === action)
        ))
        && leaderboardConsentRequest?.enabled === true
        && apiResponses.filter((item) => item.method === "POST" && item.path.endsWith("/leaderboard/consent") && item.status === 200).length === 1
        && blockedUnmockedMutationPaths.length === 0 && failedRequests.length === 0 && pageErrors.length === 0,
    };
  } else if (requestedSurfaceTest === "learned-review-intro-touch") {
    const touchTrace = [];
    await page.evaluate(() => {
      window.__foxiesDeckLearnedReviewIntroTrace = [];
      const selector = [
        '[data-tutorial-target="repeat-learned"]',
        '[data-mobile-bottom-sheet][aria-label="Make learned words stick"] button',
        '[role="dialog"][aria-labelledby="upgrade-dialog-title"] button',
      ].join(",");
      for (const type of ["pointerdown", "pointerup", "click"]) {
        document.addEventListener(type, (event) => {
          const element = event.target instanceof Element ? event.target.closest(selector) : null;
          if (!element) return;
          const action = element.matches('[data-tutorial-target="repeat-learned"]')
            ? "open"
            : element.textContent?.trim().replace(/\\s+/gu, " ") ?? "";
          const step = document.querySelector("[data-learned-review-intro-step]")?.getAttribute("data-learned-review-intro-step") ?? null;
          window.__foxiesDeckLearnedReviewIntroTrace.push({ type, trusted: event.isTrusted, action, step });
        }, true);
      }
    });
    const tap = async (locator, action) => {
      await locator.waitFor({ state: "visible", timeout: 10_000 });
      const box = await locator.boundingBox();
      if (!box) throw new Error(`Learned-review ${action} control has no visible Android touch bounds.`);
      return dispatchAndroidTouchTap(page, box.x + box.width / 2, box.y + box.height / 2);
    };
    const waitForStep = async (expectedStep, timeout) => page.waitForFunction((stepNumber) => {
      const sheet = Array.from(document.querySelectorAll(
        '[data-mobile-bottom-sheet][aria-label="Make learned words stick"]',
      )).find((element) => element.getAttribute("aria-hidden") === "false" && element.getClientRects().length > 0);
      const step = sheet?.querySelector("[data-learned-review-intro-step]");
      return step?.getAttribute("data-learned-review-intro-step") === String(stepNumber)
        && step.getClientRects().length > 0;
    }, expectedStep, { timeout }).then(() => true).catch(() => false);
    const trigger = page.locator('[data-tutorial-target="repeat-learned"]');
    const learnedCardCount = syntheticInventory.filter((card) => card.status === "learned").length;
    const triggerEnabled = learnedCardCount === 1 && await trigger.isEnabled().catch(() => false);
    const openTouchPoint = triggerEnabled ? await tap(trigger, "open") : null;
    const intro = page.locator('[data-mobile-bottom-sheet][aria-hidden="false"][aria-label="Make learned words stick"]');
    const stepOneVisible = Boolean(openTouchPoint)
      && await waitForStep(1, 15_000);
    const seenFlagAfterOpen = await page.evaluate(() => {
      const raw = localStorage.getItem("foxiesdeck:local-card-study:v1");
      try { return JSON.parse(raw ?? "null")?.state?.learnedReviewIntroSeen === true; } catch { return false; }
    });
    const continueOne = intro.getByRole("button", { name: "Continue", exact: true });
    const continueOneTouchPoint = stepOneVisible ? await tap(continueOne, "continue-step-one") : null;
    const stepTwoVisible = Boolean(continueOneTouchPoint)
      && await waitForStep(2, 20_000);
    const continueTwo = intro.getByRole("button", { name: "Continue", exact: true });
    const continueTwoTouchPoint = stepTwoVisible ? await tap(continueTwo, "continue-step-two") : null;
    const stepThreeVisible = Boolean(continueTwoTouchPoint)
      && await waitForStep(3, 20_000);
    const start = intro.getByRole("button", { name: "Start!", exact: true });
    const startTouchPoint = stepThreeVisible ? await tap(start, "start") : null;
    const introClosedAfterStart = Boolean(startTouchPoint)
      && await intro.waitFor({ state: "hidden", timeout: 8_000 }).then(() => true).catch(() => false);
    const restriction = page.getByRole("dialog", { name: "A subscription is required to review learned cards", exact: true });
    const restrictionOpened = introClosedAfterStart
      && await restriction.waitFor({ state: "visible", timeout: 8_000 }).then(() => true).catch(() => false);
    const later = restriction.getByRole("button", { name: "Maybe later", exact: true });
    const dismissRestrictionTouchPoint = restrictionOpened ? await tap(later, "dismiss-restriction") : null;
    const restrictionDismissed = Boolean(dismissRestrictionTouchPoint)
      && await restriction.waitFor({ state: "hidden", timeout: 8_000 }).then(() => true).catch(() => false);
    const routeAfterFlow = await page.evaluate(() => `${location.pathname}${location.search}`);
    const trace = await page.evaluate(() => window.__foxiesDeckLearnedReviewIntroTrace ?? []);
    touchTrace.push(...trace);
    await page.screenshot({ path: screenshotPath, fullPage: false });
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      classification: "first-use learned-review intro three-step progression, local seen-state persistence, free-plan restriction and dismissal",
      interactionMethod: "ADB InputManager taps for opening, both Continue steps, Start and restriction dismissal; DOM only identifies controls and reads state",
      route: routeAfterFlow,
      landingVisible,
      learnedCardCount,
      triggerEnabled,
      openTouchPoint,
      stepOneVisible,
      seenFlagAfterOpen,
      continueOneTouchPoint,
      stepTwoVisible,
      continueTwoTouchPoint,
      stepThreeVisible,
      startTouchPoint,
      introClosedAfterStart,
      restrictionOpened,
      dismissRestrictionTouchPoint,
      restrictionDismissed,
      routeAfterFlow,
      touchTrace,
      apiResponses,
      failedRequests,
      blockedUnmockedMutationPaths,
      pageErrors,
      screenshotPath: path.relative(root, screenshotPath),
      pass: landingVisible && learnedCardCount === 1 && triggerEnabled && Boolean(openTouchPoint)
        && stepOneVisible && seenFlagAfterOpen && Boolean(continueOneTouchPoint) && stepTwoVisible
        && Boolean(continueTwoTouchPoint) && stepThreeVisible && Boolean(startTouchPoint)
        && introClosedAfterStart && restrictionOpened && Boolean(dismissRestrictionTouchPoint)
        && restrictionDismissed && routeAfterFlow === "/_vite-poc/"
        && ["open", "Continue", "Start!", "Maybe later"].every((action) => (
          touchTrace.some((event) => event.type === "click" && event.trusted === true && event.action === action)
        ))
        && blockedUnmockedMutationPaths.length === 0 && failedRequests.length === 0 && pageErrors.length === 0,
    };
  } else if (requestedSurfaceTest === "image-translate-gallery-submit-touch") {
    const serial = process.env.FOXIESDECK_ANDROID_DEVICE_SERIAL ?? "emulator-5554";
    const hostPackage = "com.LigidTools.Glidecore.vitefullqa2";
    const uiDumpRemotePath = "/sdcard/foxiesdeck-migration-image-picker.xml";
    const adb = (...args) => execFileSync("adb", ["-s", serial, ...args], {
      encoding: "utf8",
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 30_000,
    });
    const topActivityPackage = () => {
      const dump = adb("shell", "dumpsys", "activity", "activities");
      return dump.match(/topResumedActivity=.*?\s([A-Za-z0-9._]+)\//)?.[1] ?? null;
    };
    const readPickerHierarchy = () => {
      let dumpResult = "";
      for (let attempt = 0; attempt < 2; attempt += 1) {
        dumpResult = adb("shell", "uiautomator", "dump", uiDumpRemotePath);
        if (dumpResult.includes("hierchary dumped")) return adb("shell", "cat", uiDumpRemotePath);
      }
      throw new Error(`Android picker UI hierarchy unavailable: ${dumpResult.slice(-500)}`);
    };
    const findNode = (hierarchy, pattern) => (hierarchy.match(/<node\b[^>]*>/gu) ?? [])
      .find((node) => pattern.test(node));
    const tapNode = (node) => {
      const bounds = node?.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/u);
      if (!bounds) return false;
      const x = Math.round((Number(bounds[1]) + Number(bounds[3])) / 2);
      const y = Math.round((Number(bounds[2]) + Number(bounds[4])) / 2);
      adb("shell", "input", "tap", String(x), String(y));
      return true;
    };
    const tap = async (locator, label) => {
      await locator.waitFor({ state: "visible", timeout: 15_000 });
      await waitForStableVisibleTouchTarget(locator);
      const bounds = await locator.boundingBox();
      if (!bounds) throw new Error(`${label} has no Android touch bounds.`);
      return dispatchAndroidTouchTap(page, bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    };
    const result = {
      opened: false,
      tutorialDismissedByTouch: false,
      galleryTouch: null,
      nativePickerOpened: false,
      playwrightFileChooserInterception: "disabled; no filechooser listener attached",
      pickerTopActivity: null,
      foregroundPackagesAfterGallery: [],
      galleryTouchTrace: [],
      browseTapped: false,
      downloadsTapped: false,
      pickerFileNodeObserved: false,
      fileSelectionReturnedToApp: false,
      normalizationRequest: null,
      cropConfirmedByTouch: false,
      imagePreviewVisible: false,
      translationRequest: null,
      generatedTranslationVisible: false,
      savedTranslationRequest: null,
      savedTranslationOpened: false,
      pageErrors,
      failedRequests,
      blockedUnmockedMutationPaths,
      error: null,
    };
    let lastPickerHierarchy = "";
    let selectedFixture = false;
    try {
      const trigger = page.locator('[data-tutorial-target="landing-image-translate"]');
      result.imageTranslateTrigger = await trigger.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        const x = rect.left + rect.width / 2;
        const y = rect.top + rect.height / 2;
        const hit = document.elementFromPoint(x, y);
        const style = getComputedStyle(element);
        return {
          visible: rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none",
          rect: rect.toJSON(),
          centerHit: hit === element || Boolean(hit && element.contains(hit)),
          hitTag: hit?.tagName ?? null,
          hitTestId: hit instanceof HTMLElement ? hit.dataset.testid ?? null : null,
          pointerEvents: style.pointerEvents,
          zIndex: style.zIndex,
        };
      });
      await trigger.evaluate((element) => {
        const trace = [];
        for (const type of ["pointerdown", "pointerup", "click"]) {
          element.addEventListener(type, (event) => trace.push({ type, trusted: event.isTrusted }), { capture: true });
        }
        (window).__foxiesDeckImageTranslateTriggerTrace = trace;
      });
      result.imageTranslateTouch = await tap(trigger, "landing image-translate trigger");
      result.imageTranslateTouchTrace = await page.evaluate(() => (window).__foxiesDeckImageTranslateTriggerTrace ?? []).catch(() => []);
      const sheet = page.locator('[data-mobile-bottom-sheet][aria-hidden="false"][aria-label="Batch Text Translation"]');
      const sheetWaitStartedAt = Date.now();
      result.opened = await sheet.waitFor({ state: "visible", timeout: 30_000 }).then(() => true).catch(() => false);
      result.sheetOpenWaitMs = Date.now() - sheetWaitStartedAt;
      if (!result.opened) {
        result.sheetOpenStateDiagnostic = await page.locator("[data-mobile-bottom-sheet]").evaluateAll((elements) => elements.map((element) => ({
          ariaLabel: element.getAttribute("aria-label"),
          ariaHidden: element.getAttribute("aria-hidden"),
          role: element.getAttribute("role"),
          state: element.getAttribute("data-state"),
          visibility: getComputedStyle(element).visibility,
          rect: element.getBoundingClientRect().toJSON(),
          hasTranslationContent: element.textContent?.includes("Batch Text Translation") ?? false,
        })));
        result.sheetOpenStateDiagnosticCount = await page.locator('[data-mobile-bottom-sheet][aria-hidden="false"][aria-label="Batch Text Translation"]').count();
        throw new Error("Image-translation sheet did not match the acceptance locator after the landing touch.");
      }

      const tutorial = page.locator("[data-image-text-translate-tutorial]");
      const tutorialVisible = await tutorial.waitFor({ state: "visible", timeout: 2_000 }).then(() => true).catch(() => false);
      if (tutorialVisible) {
        result.tutorialDismissedByTouch = Boolean(await tap(page.locator("[data-image-text-translate-tutorial-next]"), "image-translation first-open tutorial"));
        await tutorial.waitFor({ state: "hidden", timeout: 5_000 });
      } else {
        result.tutorialDismissedByTouch = true;
      }

      const gallery = page.locator("[data-image-text-gallery-trigger]");
      const galleryBounds = await gallery.boundingBox();
      if (!galleryBounds) throw new Error("Gallery control has no Android touch bounds.");
      result.filePickerDiagnostics = await page.evaluate(() => {
        const trace = [];
        const nativeShowPicker = HTMLInputElement.prototype.showPicker;
        if (typeof nativeShowPicker === "function") {
          HTMLInputElement.prototype.showPicker = function (...args) {
            trace.push({ phase: "showPicker-call", inputType: this.type, userActivation: navigator.userActivation?.isActive ?? null });
            try {
              const returned = nativeShowPicker.apply(this, args);
              trace.push({ phase: "showPicker-return", returnedType: typeof returned });
              return returned;
            } catch (error) {
              trace.push({ phase: "showPicker-throw", errorName: error instanceof Error ? error.name : "unknown" });
              throw error;
            }
          };
        }
        window.addEventListener("click", (event) => {
          if (event.target instanceof HTMLInputElement && event.target.type === "file") {
            trace.push({ phase: "file-input-click", trusted: event.isTrusted, userActivation: navigator.userActivation?.isActive ?? null });
          }
        }, true);
        (window).__foxiesDeckFilePickerDiagnostics = trace;
        const input = Array.from(document.querySelectorAll('input[type="file"]')).find((candidate) => !candidate.hasAttribute("capture"));
        return {
          showPickerAvailable: typeof nativeShowPicker === "function",
          inputPresent: input instanceof HTMLInputElement,
          inputDisplay: input ? getComputedStyle(input).display : null,
          inputVisibility: input ? getComputedStyle(input).visibility : null,
          inputRect: input?.getBoundingClientRect().toJSON() ?? null,
          secureContext: isSecureContext,
        };
      });
      await gallery.evaluate((element) => {
        const trace = [];
        for (const type of ["pointerdown", "pointerup", "click"]) {
          element.addEventListener(type, (event) => trace.push({ type, trusted: event.isTrusted }), { capture: true });
        }
        (window).__foxiesDeckGalleryTouchTrace = trace;
      });
      result.galleryTouch = await dispatchAndroidTouchTap(page, galleryBounds.x + galleryBounds.width / 2, galleryBounds.y + galleryBounds.height / 2);
      result.galleryTouchTrace = await page.evaluate(() => (window).__foxiesDeckGalleryTouchTrace ?? []).catch(() => []);
      result.filePickerDiagnostics.trace = await page.evaluate(() => (window).__foxiesDeckFilePickerDiagnostics ?? []).catch(() => []);
      const pickerDeadline = Date.now() + 15_000;
      while (Date.now() < pickerDeadline) {
        const foregroundPackage = topActivityPackage();
        if (foregroundPackage && !result.foregroundPackagesAfterGallery.includes(foregroundPackage)) {
          result.foregroundPackagesAfterGallery.push(foregroundPackage);
        }
        if (["com.google.android.photopicker", "com.android.documentsui", "com.google.android.documentsui"]
          .includes(foregroundPackage)) {
          result.nativePickerOpened = true;
          result.pickerTopActivity = foregroundPackage;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
      if (!result.nativePickerOpened) {
        const fallbackButton = await page.evaluate(() => {
          const input = Array.from(document.querySelectorAll('input[type="file"]')).find((candidate) => !candidate.hasAttribute("capture"));
          if (!(input instanceof HTMLInputElement)) return null;
          const button = document.createElement("button");
          button.type = "button";
          button.dataset.qaFilePickerFallback = "true";
          button.textContent = "Temporary QA input.click fallback";
          Object.assign(button.style, {
            position: "fixed", zIndex: "2147483647", left: "8px", top: "8px",
            width: "260px", height: "56px", opacity: "0.99", background: "#fff", color: "#000",
          });
          button.addEventListener("click", () => input.click(), { once: true });
          document.body.append(button);
          return { rect: button.getBoundingClientRect().toJSON() };
        });
        if (fallbackButton?.rect) {
          result.filePickerDiagnostics.fallbackInputClickTried = true;
          await dispatchAndroidTouchTap(page, fallbackButton.rect.x + fallbackButton.rect.width / 2, fallbackButton.rect.y + fallbackButton.rect.height / 2);
          const fallbackDeadline = Date.now() + 5_000;
          while (Date.now() < fallbackDeadline) {
            const foregroundPackage = topActivityPackage();
            if (["com.google.android.photopicker", "com.android.documentsui", "com.google.android.documentsui"].includes(foregroundPackage)) {
              result.filePickerDiagnostics.fallbackPickerOpened = true;
              result.filePickerDiagnostics.fallbackPickerPackage = foregroundPackage;
              break;
            }
            await new Promise((resolve) => setTimeout(resolve, 250));
          }
          result.filePickerDiagnostics.trace = await page.evaluate(() => (window).__foxiesDeckFilePickerDiagnostics ?? []).catch(() => []);
          await page.evaluate(() => document.querySelector("[data-qa-file-picker-fallback]")?.remove()).catch(() => undefined);
          if (result.filePickerDiagnostics.fallbackPickerOpened) {
            adb("shell", "input", "keyevent", "4");
            await new Promise((resolve) => setTimeout(resolve, 500));
          }
        }
      }
      if (!result.nativePickerOpened) throw new Error("Gallery tap did not launch a recognized Android photo/document picker Activity.");

      const fileDeadline = Date.now() + 20_000;
      let browseAttempted = false;
      let photoPickerMoreOpened = false;
      let downloadsAttempted = false;
      while (Date.now() < fileDeadline && !selectedFixture) {
        lastPickerHierarchy = readPickerHierarchy();
        const fileNode = findNode(lastPickerHierarchy, new RegExp(imageTranslateFixtureName, "iu"));
        if (fileNode) {
          result.pickerFileNodeObserved = true;
          selectedFixture = tapNode(fileNode);
          break;
        }
        if (result.pickerTopActivity === "com.google.android.photopicker" && !photoPickerMoreOpened) {
          const moreNode = findNode(lastPickerHierarchy, /(?:text="More"|content-desc="More")/iu);
          if (moreNode && tapNode(moreNode)) {
            photoPickerMoreOpened = true;
            await new Promise((resolve) => setTimeout(resolve, 300));
            continue;
          }
        }
        if (!browseAttempted) {
          const browseNode = findNode(lastPickerHierarchy, /(?:Browse|Browse other apps)/iu);
          if (browseNode && tapNode(browseNode)) {
            browseAttempted = true;
            result.browseTapped = true;
            await new Promise((resolve) => setTimeout(resolve, 500));
            continue;
          }
        }
        if (browseAttempted && !downloadsAttempted) {
          const downloadsNode = findNode(lastPickerHierarchy, /Downloads?/iu);
          if (downloadsNode && tapNode(downloadsNode)) {
            downloadsAttempted = true;
            result.downloadsTapped = true;
            await new Promise((resolve) => setTimeout(resolve, 500));
            continue;
          }
        }
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
      if (!selectedFixture) throw new Error("Android picker did not expose the synthetic image fixture.");

      const normalizationResponsePromise = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.origin === appOrigin && url.pathname.endsWith("/cards/normalize-image") && response.request().method() === "POST";
      }, { timeout: 20_000 }).then((response) => ({ response }), (error) => ({ error }));
      const cropDialog = page.locator("[data-image-crop-dialog]");
      result.cropDialogOpened = await cropDialog.waitFor({ state: "visible", timeout: 25_000 }).then(() => true).catch(() => false);
      const normalizationResult = await normalizationResponsePromise;
      if ("error" in normalizationResult) throw normalizationResult.error;
      result.normalizationRequest = {
        status: normalizationResult.response.status(),
        ...imageNormalizationRequest,
      };
      result.fileSelectionReturnedToApp = topActivityPackage() === hostPackage && result.cropDialogOpened;
      if (!result.cropDialogOpened) throw new Error("The selected gallery image did not reach the in-app crop sheet.");

      const cropConfirm = cropDialog.locator("footer button");
      await cropConfirm.waitFor({ state: "visible", timeout: 10_000 });
      await page.waitForFunction(() => {
        const button = document.querySelector("[data-image-crop-dialog] footer button");
        return Boolean(button && !button.disabled && document.querySelector("[data-crop-selection]"));
      }, undefined, { timeout: 10_000 });
      await tap(cropConfirm, "confirm image crop");
      await cropDialog.waitFor({ state: "hidden", timeout: 10_000 });
      result.cropConfirmedByTouch = true;
      result.imagePreviewVisible = await page.locator("[data-image-text-image-preview]").waitFor({ state: "visible", timeout: 10_000 }).then(() => true).catch(() => false);
      if (!result.imagePreviewVisible) throw new Error("Confirmed crop was not added to the image-translation input.");

      const translationResponsePromise = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.origin === appOrigin && url.pathname.endsWith("/cards/image-text-translate") && response.request().method() === "POST";
      }, { timeout: 20_000 }).then((response) => ({ response }), (error) => ({ error }));
      await tap(page.locator(".image-text-translate-primary-action"), "generate image translation");
      const translationResult = await translationResponsePromise;
      if ("error" in translationResult) throw translationResult.error;
      result.translationRequest = {
        status: translationResult.response.status(),
        mode: imageTextTranslationRequest?.mode ?? null,
        targetLanguage: imageTextTranslationRequest?.targetLanguage ?? null,
        imageCount: imageTextTranslationRequest?.images?.length ?? 0,
        imageMime: imageTextTranslationRequest?.images?.[0]?.slice(0, "data:image/jpeg;base64,".length) ?? null,
        answerQuestions: imageTextTranslationRequest?.answerQuestions ?? null,
      };
      result.generatedTranslationVisible = await page.locator("[data-image-text-translation-detail]").getByText("This is a synthetic test.", { exact: true })
        .waitFor({ state: "visible", timeout: 10_000 }).then(() => true).catch(() => false);
      if (!result.generatedTranslationVisible) throw new Error("Synthetic OCR/translation response did not render in the details sheet.");

      const saveDeadline = Date.now() + 10_000;
      while (!imageTranslationSaveRequest && Date.now() < saveDeadline) await new Promise((resolve) => setTimeout(resolve, 100));
      result.savedTranslationRequest = imageTranslationSaveRequest
        ? { action: imageTranslationSaveRequest.action, sourceLanguage: imageTranslationSaveRequest.sourceLanguage, nativeLocale: imageTranslationSaveRequest.nativeLocale, sentenceCount: imageTranslationSaveRequest.sentences?.length ?? 0 }
        : null;
      if (!imageTranslationSaveRequest) throw new Error("Generated translation was not submitted to the isolated save action.");

      await tap(page.locator("[data-image-text-translations-trigger]"), "open saved translations");
      const savedRow = page.locator('[data-image-text-translation-id="f1e7a0c2-9d8b-4a6f-8c31-5e2a7b9d4f60"]');
      result.savedTranslationOpened = await savedRow.waitFor({ state: "visible", timeout: 10_000 }).then(async () => {
        await tap(savedRow, "open saved translation");
        return page.locator("[data-image-text-translation-detail]").getByText("This is a synthetic test.", { exact: true })
          .waitFor({ state: "visible", timeout: 10_000 }).then(() => true).catch(() => false);
      }).catch(() => false);
      if (!result.savedTranslationOpened) throw new Error("The saved synthetic translation could not be reopened from its history list.");
    } catch (error) {
      result.error = error instanceof Error ? error.message : String(error);
      result.pickerHierarchyTail = lastPickerHierarchy.slice(-8_000);
      result.pageErrors = [...pageErrors];
      result.failedRequests = [...failedRequests];
    }
    await page.screenshot({ path: screenshotPath, fullPage: false }).catch(() => undefined);
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      interactionMethod: "ADB InputManager touches for app and system-picker UI; DOM only identifies controls and observes app state. Picker launch and file-result/crop acceptance are reported as separate assertions.",
      route: await page.evaluate(() => `${location.pathname}${location.search}`).catch(() => null),
      syntheticImageFile: imageTranslateFixtureName,
      normalizationEndpointFixtureResponse: "valid JPEG derived from the synthetic dashboard screenshot; production normalizer and OCR provider were intercepted and not called",
      result,
      apiResponses,
      failedRequests,
      pageErrors,
      browserConsoleErrors,
      blockedUnmockedMutationPaths,
      screenshotPath: path.relative(root, screenshotPath),
      pass: result.opened && result.tutorialDismissedByTouch && result.nativePickerOpened
        && result.pickerFileNodeObserved && result.fileSelectionReturnedToApp
        && result.normalizationRequest?.status === 200 && result.normalizationRequest?.byteLength > 0
        && result.normalizationRequest?.fixtureFilenameObserved === true
        && result.cropConfirmedByTouch && result.imagePreviewVisible
        && result.translationRequest?.status === 200 && result.translationRequest?.mode === "image"
        && result.translationRequest?.imageCount === 1 && result.translationRequest?.imageMime === "data:image/jpeg;base64,"
        && result.generatedTranslationVisible && result.savedTranslationRequest?.action === "save"
        && result.savedTranslationOpened && blockedUnmockedMutationPaths.length === 0
        && failedRequests.length === 0 && pageErrors.length === 0 && browserConsoleErrors.length === 0,
    };
  } else if (requestedSurfaceTest === "landing-card-sheets-touch" || requestedSurfaceTest === "image-translate-touch") {
    const cases = [
      { name: "custom-card", trigger: '[data-tutorial-target="landing-create-card"]', overlay: '[data-mobile-bottom-sheet][data-tutorial-layer="custom-card"]' },
      { name: "card-groups", trigger: '[data-tutorial-target="landing-card-groups"]', overlay: '[data-mobile-bottom-sheet][data-tutorial-layer="card-groups"]' },
      {
        name: "image-translate",
        trigger: '[data-tutorial-target="landing-image-translate"]',
        // This surface intentionally does not set tutorialLayer on its shared
        // sheet shell. Identify the actual open dialog by its accessible name
        // instead of treating a missing test-only data attribute as an app failure.
        overlay: '[data-mobile-bottom-sheet][aria-hidden="false"][aria-label="Batch Text Translation"]',
        tutorial: "[data-image-text-translate-tutorial]",
        tutorialContinue: "[data-image-text-translate-tutorial-next]",
      },
    ];
    const selectedCases = requestedSurfaceTest === "image-translate-touch"
      ? cases.filter((surface) => surface.name === "image-translate")
      : cases;
    const surfaceResults = [];
    for (const surface of selectedCases) {
      const result = { name: surface.name, opened: false, tutorialDismissedByTouch: null, closeTouchDispatched: false, closedByTouch: false, error: null };
      try {
        const trigger = page.locator(surface.trigger).first();
        await trigger.waitFor({ state: "visible", timeout: 15_000 });
        const triggerBox = await trigger.boundingBox();
        if (!triggerBox) throw new Error(`${surface.name}: trigger has no Android touch bounds.`);
        result.openTouchPoint = await dispatchAndroidTouchTap(
          page,
          triggerBox.x + triggerBox.width / 2,
          triggerBox.y + triggerBox.height / 2,
        );
        const overlay = page.locator(surface.overlay);
        result.opened = await overlay.waitFor({ state: "visible", timeout: 10_000 })
          .then(() => true)
          .catch(() => false);
        if (!result.opened) {
          result.failureDiagnostic = await page.evaluate((triggerSelector) => {
            const triggerElement = document.querySelector(triggerSelector);
            const rect = triggerElement?.getBoundingClientRect();
            const hit = rect ? document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) : null;
            return {
              route: `${location.pathname}${location.search}`,
              dashboardVisible: Boolean(document.querySelector("[data-mobile-landing-dashboard]")?.getClientRects().length),
              trigger: triggerElement ? {
                visible: Boolean(triggerElement.getClientRects().length),
                ariaLabel: triggerElement.getAttribute("aria-label"),
                focused: document.activeElement === triggerElement,
                rect: rect?.toJSON() ?? null,
              } : null,
              hitTargetTutorial: hit?.closest("[data-tutorial-target]")?.getAttribute("data-tutorial-target") ?? null,
              openImageSheetCount: Array.from(document.querySelectorAll('[data-mobile-bottom-sheet][aria-hidden="false"]'))
                .filter((sheet) => sheet.getAttribute("aria-label") === "Batch Text Translation")
                .length,
              openSheetLayers: Array.from(document.querySelectorAll('[data-mobile-bottom-sheet][aria-hidden="false"]'))
                .map((sheet) => ({ label: sheet.getAttribute("aria-label"), tutorialLayer: sheet.dataset.tutorialLayer ?? null })),
              translateTutorialVisible: Boolean(document.querySelector("[data-image-text-translate-tutorial]")?.getClientRects().length),
            };
          }, surface.trigger);
          result.failureDiagnostic.pageErrorCount = pageErrors.length;
        }
        if (result.opened && surface.tutorial) {
          const tutorial = page.locator(surface.tutorial);
          const tutorialShown = await tutorial.waitFor({ state: "visible", timeout: 2_000 })
            .then(() => true)
            .catch(() => false);
          result.tutorialDismissedByTouch = !tutorialShown;
          if (tutorialShown) {
            const tutorialContinue = page.locator(surface.tutorialContinue);
            const continueBox = await tutorialContinue.boundingBox();
          if (!continueBox) throw new Error(`${surface.name}: first-open tutorial has no Android touch target.`);
          await waitForStableVisibleTouchTarget(tutorialContinue);
          await tutorialContinue.evaluate((element) => {
            window.__foxiesDeckImageTutorialTouchTrace = [];
            for (const type of ["pointerdown", "pointerup", "click"]) {
              element.addEventListener(type, () => window.__foxiesDeckImageTutorialTouchTrace.push(type), { capture: true });
            }
          });
          const stableContinueBox = await tutorialContinue.boundingBox();
          if (!stableContinueBox) throw new Error(`${surface.name}: first-open tutorial did not settle in the Android viewport.`);
          result.tutorialTouchPoint = await dispatchAndroidTouchTap(
            page,
            stableContinueBox.x + stableContinueBox.width / 2,
            stableContinueBox.y + stableContinueBox.height / 2,
          );
          result.tutorialTouchTrace = await page.evaluate(() => window.__foxiesDeckImageTutorialTouchTrace ?? []);
            result.tutorialDismissedByTouch = await tutorial.waitFor({ state: "hidden", timeout: 5_000 })
              .then(() => true)
              .catch(() => false);
          }
        }
      if (result.opened && result.tutorialDismissedByTouch !== false) {
        const closeButton = overlay.locator("button[data-mobile-back-close]").first();
        await closeButton.waitFor({ state: "visible", timeout: 10_000 });
        await waitForStableVisibleTouchTarget(closeButton);
        result.closeButtonHitTest = await closeButton.evaluate((element) => {
          const rect = element.getBoundingClientRect();
          const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
          window.__foxiesDeckOverlayCloseTouchTrace = [];
          for (const type of ["pointerdown", "pointerup", "click"]) {
            element.addEventListener(type, () => window.__foxiesDeckOverlayCloseTouchTrace.push(type), { capture: true });
          }
          return {
            rect: rect.toJSON(),
            hitTag: hit?.tagName ?? null,
            hitIsCloseButton: hit === element || Boolean(hit?.closest("button[data-mobile-back-close]") === element),
            hitStack: document.elementsFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
              .slice(0, 6)
              .map((candidate) => ({
                tag: candidate.tagName,
                id: candidate.id || null,
                className: typeof candidate.className === "string" ? candidate.className.slice(0, 140) : null,
                ariaLabel: candidate.getAttribute("aria-label"),
                zIndex: getComputedStyle(candidate).zIndex,
                pointerEvents: getComputedStyle(candidate).pointerEvents,
                rect: candidate.getBoundingClientRect().toJSON(),
              })),
          };
        });
        result.openScreenshotPath = path.relative(root, screenshotPath.replace(/\.png$/i, `-${surface.name}-open.png`));
        await page.screenshot({ path: screenshotPath.replace(/\.png$/i, `-${surface.name}-open.png`), fullPage: false });
        const closeBox = await closeButton.boundingBox();
        if (!closeBox) throw new Error(`${surface.name}: close action has no Android touch bounds.`);
        result.closeTouchPoint = await dispatchAndroidTouchTap(
            page,
            closeBox.x + closeBox.width / 2,
            closeBox.y + closeBox.height / 2,
        );
        result.closeTouchDispatched = true;
        result.closedByTouch = await overlay.waitFor({ state: "hidden", timeout: 10_000 })
          .then(() => true)
          .catch(() => false);
        result.closeButtonTouchTrace = await page.evaluate(() => window.__foxiesDeckOverlayCloseTouchTrace ?? []);
        result.overlayAfterTouch = await overlay.evaluate((element) => ({
          ariaHidden: element.getAttribute("aria-hidden"),
          visibility: getComputedStyle(element).visibility,
          display: getComputedStyle(element).display,
          rect: element.getBoundingClientRect().toJSON(),
        })).catch(() => null);
      }
      } catch (error) {
        result.error = error instanceof Error ? error.message : String(error);
      }
      result.passed = result.opened
        && result.tutorialDismissedByTouch !== false
        && result.closeTouchDispatched
        && result.closedByTouch
        && !result.error;
      surfaceResults.push(result);
      if (!result.closedByTouch) {
        // Keyboard dismissal is recovery only; it never contributes to touch acceptance.
        await page.keyboard.press("Escape").catch(() => undefined);
        await page.waitForTimeout(500);
      }
    }
    await page.screenshot({ path: screenshotPath, fullPage: false });
    report = {
      mode: "android-webview-local-vite-with-synthetic-auth-and-mocked-backend",
      focusedSurface: requestedSurfaceTest,
      interactionMethod: "adb shell input tap through Android InputManager; automated touch injection on the configured device, not a manual finger tap",
      route: await page.evaluate(() => `${location.pathname}${location.search}`),
      viewport: await page.evaluate(() => ({ width: innerWidth, height: innerHeight, devicePixelRatio })),
      landingVisible,
      authenticatedAccountMenuVisible,
      surfaceResults,
      pageErrors,
      screenshotPath: path.relative(root, screenshotPath),
      pass: landingVisible && surfaceResults.every((surface) => surface.passed) && pageErrors.length === 0,
    };
  } else {
  const landingCardActions = {
    cardCenterOpened: false,
    drawOverlayOpened: false,
    swipeMutationObserved: false,
    swipeCardPersistedLocally: false,
    swipeTierBehaviorRecorded: false,
    swipeCardSourceKey: null,
    swipeCardTier: null,
    customCardFormOpened: false,
    groupsOverlayOpened: false,
    groupExpanded: false,
    batchMutationObserved: false,
    groupCardPersistedLocally: false,
    groupCardSourceKey: null,
  };
  await page.locator('[data-tutorial-target="landing-card-center"]').click({ position: { x: 64, y: 28 } });
  landingCardActions.cardCenterOpened = await page.locator("[data-mobile-card-filters]").isVisible().catch(() => false);

  await page.locator('[data-tutorial-target="landing-draw-cards"]').click();
  const swipeLayer = page.locator('[data-tutorial-layer="draw-cards"]');
  landingCardActions.drawOverlayOpened = await swipeLayer.waitFor({ state: "visible", timeout: 15_000 })
    .then(() => true)
    .catch(() => false);
  if (landingCardActions.drawOverlayOpened) {
    await swipeLayer.locator("button[data-mobile-back-close]").click();
    await swipeLayer.waitFor({ state: "hidden", timeout: 5_000 }).catch(() => undefined);
  }

  await page.locator('[data-tutorial-target="landing-create-card"]').click();
  const customCardLayer = page.locator('[data-tutorial-layer="custom-card"]');
  landingCardActions.customCardFormOpened = await customCardLayer.locator("#mobile-custom-term")
    .waitFor({ state: "visible", timeout: 10_000 })
    .then(() => true)
    .catch(() => false);
  if (landingCardActions.customCardFormOpened) {
    await customCardLayer.locator("button[data-mobile-back-close]").click();
    await customCardLayer.waitFor({ state: "hidden", timeout: 5_000 }).catch(() => undefined);
  }

  await page.setViewportSize(originalViewport);

  const inventoryAdd = {
    cardTerm: null,
    mutationPath: null,
    mutationSourceKey: null,
    mutationObserved: false,
    localInventoryPersisted: false,
    routeAfterNavigation: null,
    routeNavigationMethod: null,
    visibleMatchingCardCount: 0,
    cardVisibleAfterNavigation: false,
  };
  // Android's compact bottom navigation intentionally has no standalone
  // Card Draw item. Exercise the migrated route through the same browser
  // history event React Router handles, rather than widening the viewport or
  // relying on a desktop-only navigation link.
  await navigateToReactRouterRoute(page, "/card-draw");
  inventoryAdd.routeNavigationMethod = "react-router-browser-history-popstate";
  await page.locator("[data-card-draw-workbench]").waitFor({ state: "visible", timeout: 20_000 });
  await page.waitForFunction(() => {
    const button = document.querySelector("[data-card-draw-main-action] button");
    return Boolean(button && button.getClientRects().length > 0 && !button.disabled);
  }, undefined, { timeout: 20_000 });
  await page.locator("[data-card-draw-main-action] button").click();
  const firstCardBack = page.locator('[data-card-deal-index="0"] article[data-card-face="back"]');
  await firstCardBack.waitFor({ state: "visible", timeout: 20_000 });
  inventoryAdd.cardTerm = await firstCardBack.getAttribute("aria-label");
  await firstCardBack.click();
  const addResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.origin === appOrigin
      && url.pathname === "/api/mobile/v1/mutate"
      && response.request().method() === "POST";
  }, { timeout: 15_000 });
  await page.locator('[data-card-deal-index="0"] [data-tutorial-target="card-add"]').click();
  const mutationResponse = await addResponse;
  inventoryAdd.mutationPath = new URL(mutationResponse.url()).pathname;
  inventoryAdd.mutationSourceKey = mutationResponse.request().postDataJSON().sourceKey ?? null;
  await page.waitForFunction((sourceKey) => {
    try {
      const persisted = JSON.parse(localStorage.getItem("foxiesdeck:v3") ?? "null");
      return Array.isArray(persisted?.state?.cards)
        && persisted.state.cards.some((card) => card.cardId === sourceKey);
    } catch {
      return false;
    }
  }, inventoryAdd.mutationSourceKey, { timeout: 10_000 });
  inventoryAdd.localInventoryPersisted = true;
  await navigateToReactRouterRoute(page, "/my-cards");
  await page.locator("[data-my-cards-page]").waitFor({ state: "visible", timeout: 20_000 });
  inventoryAdd.routeAfterNavigation = await page.evaluate(() => `${location.pathname}${location.search}`);
  const visibleCardTerm = inventoryAdd.cardTerm?.replace(/:\s*Click to flip$/, "") ?? "";
  inventoryAdd.visibleMatchingCardCount = visibleCardTerm
    ? await page.locator('article[data-card-learning-status="active"]').evaluateAll((articles, term) =>
      articles.filter((article) => {
        const ariaLabel = article.getAttribute("aria-label") ?? "";
        return (ariaLabel === term || ariaLabel.startsWith(`${term}: `))
          && article.getClientRects().length > 0;
      }).length,
    visibleCardTerm)
    : 0;
  inventoryAdd.cardVisibleAfterNavigation = inventoryAdd.visibleMatchingCardCount > 0;
  inventoryAdd.mutationObserved = inventoryAddMutation?.operation === "add_card"
    && inventoryAdd.mutationPath === "/api/mobile/v1/mutate"
    && inventoryAddMutation.sourceKey === inventoryAdd.mutationSourceKey;

  const learnFlow = {
    landingLanguage: null,
    matchingActiveCardPresent: false,
    startLearningEnabled: false,
    route: null,
    presentationSelectionVisible: false,
    countSelectionVisible: false,
    countOptionsReady: false,
    countOptionsWaitMs: null,
    countSelectionDomClickFallback: false,
    countOptionButtons: [],
    countSelectionState: null,
    quizQuestionVisible: false,
    questionType: null,
    questionReadyMs: null,
    answerAttempts: [],
    mockedPracticeAttempts: [],
    answeredQuestionCount: 0,
    repetitionIntroSeen: false,
    repetitionCardCompleted: false,
    resultMessageVisible: false,
    resultMessageContinued: false,
    resultMessageDomClickFallback: false,
    completionProgressVisible: false,
    quizCompletionVisible: false,
    quizResultStage: null,
    quizPreparationResources: [],
    longTasksDuringQuizPrep: [],
    quizWorkerTimings: [],
  };
  learnFlowDiagnostics = learnFlow;
  await page.setViewportSize(originalViewport);
  const cookieNoticeAccept = page.locator('[data-cookie-notice] button:visible');
  if (await cookieNoticeAccept.count()) await cookieNoticeAccept.click();
  await page.locator('[data-mobile-main-nav] a:visible').nth(2).click({ timeout: 10_000 });
  await page.locator("[data-mobile-landing-dashboard]").waitFor({ state: "visible", timeout: 20_000 });
  const landingState = await page.evaluate((sourceKey) => {
    let matchingActiveCardPresent = false;
    try {
      const persisted = JSON.parse(localStorage.getItem("foxiesdeck:v3") ?? "null");
      matchingActiveCardPresent = Array.isArray(persisted?.state?.cards)
        && persisted.state.cards.some((card) => card.cardId === sourceKey && card.status === "active");
    } catch {}
    return {
      landingLanguage: localStorage.getItem("foxiesdeck:landing-card-language"),
      matchingActiveCardPresent,
    };
  }, inventoryAdd.mutationSourceKey);
  learnFlow.landingLanguage = landingState.landingLanguage;
  learnFlow.matchingActiveCardPresent = landingState.matchingActiveCardPresent;
  await page.waitForFunction(() => {
    const button = document.querySelector('[data-tutorial-target="start-learning"]');
    return Boolean(button && !button.hasAttribute("disabled"));
  }, undefined, { timeout: 20_000 }).catch(() => undefined);
  const startLearningButton = page.locator('[data-tutorial-target="start-learning"]');
  learnFlow.startLearningEnabled = await startLearningButton.count() > 0
    && await startLearningButton.isEnabled().catch(() => false);
  if (learnFlow.startLearningEnabled) await startLearningButton.click();
  const quizPrepStartedAt = await page.evaluate(() => performance.now());
  learnFlow.presentationSelectionVisible = await page.locator("[data-quiz-presentation-selection]")
    .waitFor({ state: "visible", timeout: 30_000 })
    .then(() => true)
    .catch(() => false);
  if (learnFlow.presentationSelectionVisible) {
    await page.locator('[data-quiz-presentation="classic"]').click();
    learnFlow.countSelectionVisible = await page.locator("[data-quiz-count-selection]")
      .waitFor({ state: "visible", timeout: 15_000 })
      .then(() => true)
      .catch(() => false);
  }
  if (learnFlow.countSelectionVisible) {
    const countOptionsStartedAt = Date.now();
    const firstCountOption = page.locator("[data-quiz-count-options] button").first();
    const countOptionsDeadline = countOptionsStartedAt + 30_000;
    while (Date.now() < countOptionsDeadline) {
      const visible = await firstCountOption.isVisible().catch(() => false);
      const enabled = visible && await firstCountOption.isEnabled().catch(() => false);
      if (enabled) {
        learnFlow.countOptionsReady = true;
        break;
      }
      await page.waitForTimeout(250);
    }
    learnFlow.countOptionsWaitMs = Date.now() - countOptionsStartedAt;
    learnFlow.countSelectionState = await page.locator("[data-quiz-count-selection]").evaluate((section) => ({
      ready: section.getAttribute("data-quiz-count-ready"),
      launching: section.getAttribute("data-quiz-count-launching"),
      introVisible: Boolean(section.querySelector("[data-quiz-count-intro]")),
      introPhase: section.querySelector("[data-quiz-count-intro]")?.getAttribute("data-phase") ?? null,
    })).catch(() => null);
    learnFlow.countOptionButtons = await page.locator("[data-quiz-count-options] button").evaluateAll((buttons) =>
      buttons.map((button) => ({
        label: button.getAttribute("aria-label"),
        disabled: button.disabled,
        busy: button.getAttribute("aria-busy"),
      })),
    ).catch(() => []);
    if (learnFlow.countOptionsReady) {
      const questionStartedAt = Date.now();
      try {
        await firstCountOption.click({ timeout: 5_000 });
      } catch (clickError) {
        // The one-card choice navigates within React immediately; Android
        // WebView/CDP may time out waiting for an animated target to stabilize
        // even though it is enabled. Confirm the route transition first; if it
        // did not start, dispatch the same button's DOM click and verify UI state.
        const questionSelector = "[data-quiz-question-content]:visible";
        let questionStartedAfterClickTimeout = await page.locator(questionSelector)
          .first()
          .waitFor({ state: "visible", timeout: 1_500 })
          .then(() => true)
          .catch(() => false);
        if (!questionStartedAfterClickTimeout) {
          const launchStarted = await page.locator("[data-quiz-count-selection]")
            .getAttribute("data-quiz-count-launching")
            .then((value) => value === "true")
            .catch(() => false);
          if (!launchStarted) {
            learnFlow.countSelectionDomClickFallback = true;
            await firstCountOption.evaluate((button) => {
              if (button instanceof HTMLButtonElement && !button.disabled) button.click();
            }).catch(() => undefined);
          }
          questionStartedAfterClickTimeout = await page.locator(questionSelector)
            .first()
            .waitFor({ state: "visible", timeout: 20_000 })
            .then(() => true)
            .catch(() => false);
        }
        learnFlow.questionStartedAfterClickTimeout = questionStartedAfterClickTimeout;
        if (!questionStartedAfterClickTimeout) throw clickError;
      }
      learnFlow.quizQuestionVisible = await page.locator("[data-quiz-question-content]:visible")
        .first()
        .waitFor({ state: "visible", timeout: 60_000 })
        .then(() => true)
        .catch(() => false);
      if (learnFlow.quizQuestionVisible) {
        learnFlow.questionReadyMs = Date.now() - questionStartedAt;
        learnFlow.questionType = await page.locator("[data-quiz-question-content]:visible")
          .first()
          .getAttribute("data-quiz-question-content");

        const resultView = page.locator('[data-quiz-result-view][data-transition-state="visible"]');
        const answerSelectors = {
          "true-false": "[data-quiz-true-false-option]",
          choice: "[data-quiz-option]",
          listening: "[data-quiz-listening-option]",
          definition: "[data-quiz-definition-option]",
          group: "[data-quiz-group-option]",
          "sentence-completion": "[data-quiz-sentence-option]",
        };
        const learnedCorrectAnswers = new Map();
        for (let attempt = 0; attempt < 10; attempt += 1) {
          if (await resultView.isVisible().catch(() => false)) break;
          const activeBonusQuestion = page.locator("[data-bonus-question]:visible").first();
          if (await activeBonusQuestion.isVisible().catch(() => false)) {
            const skipBonus = page.locator("[data-quiz-skip]:visible").first();
            if (!await skipBonus.isVisible().catch(() => false)) break;
            await skipBonus.click({ timeout: 5_000 });
            learnFlow.answeredQuestionCount += 1;
            const bonusContinue = page.locator("[data-quiz-mobile-feedback-next]:visible").first();
            const bonusNext = page.locator("[data-bonus-next]:visible").first();
            const bonusFeedbackReady = await Promise.race([
              bonusContinue.waitFor({ state: "visible", timeout: 12_000 }).then(() => "feedback").catch(() => null),
              bonusNext.waitFor({ state: "visible", timeout: 12_000 }).then(() => "bonus-next").catch(() => null),
            ]);
            if (bonusFeedbackReady === "feedback") await bonusContinue.evaluate((button) => button.click());
            else if (bonusFeedbackReady === "bonus-next") await bonusNext.click({ timeout: 5_000 });
            else break;
            await resultView.waitFor({ state: "visible", timeout: 12_000 }).catch(() => undefined);
            continue;
          }
          const progressReveal = page.locator("[data-quiz-card-progress-reveal]:visible").first();
          if (await progressReveal.isVisible().catch(() => false)) {
            const startedReveal = page.locator('[data-quiz-card-progress-reveal][data-quiz-card-progress-started="true"]:visible').first();
            try {
              await progressReveal.click({ timeout: 5_000 });
            } catch {
              if (!await startedReveal.isVisible().catch(() => false)) {
                await progressReveal.evaluate((element) => {
                  if (element instanceof HTMLElement) element.click();
                }).catch(() => undefined);
              }
            }
            await startedReveal.waitFor({ state: "visible", timeout: 3_000 }).catch(() => undefined);
            const revealFinished = await startedReveal.waitFor({ state: "hidden", timeout: 12_000 })
              .then(() => true)
              .catch(() => false);
            if (!revealFinished && await startedReveal.isVisible().catch(() => false)) {
              await startedReveal.click({ timeout: 5_000 });
              await startedReveal.waitFor({ state: "hidden", timeout: 5_000 }).catch(() => undefined);
            }
            continue;
          }
          const activeQuestion = page.locator("[data-quiz-question-content]:visible").first();
          const questionType = await activeQuestion.getAttribute("data-quiz-question-content").catch(() => null);
          const selector = questionType ? answerSelectors[questionType] : null;
          const answerContext = await page.evaluate(() => {
            const visible = (element) => Boolean(element && element.getClientRects().length);
            const card = Array.from(document.querySelectorAll("[data-quiz-mobile-card]")).find(visible);
            const cardTerm = card?.getAttribute("data-quiz-card-term") ?? "";
            const cardFace = Array.from(card?.querySelectorAll("article[data-card-face]") ?? []).find(visible);
            const text = (element) => element?.textContent?.trim() ?? "";
            return {
              cardTerm,
              cardTranslation: text(cardFace?.querySelector('[data-testid="card-translation"]')),
              cardGroupImage: cardFace?.querySelector("[data-card-group-image]")?.getAttribute("src") ?? null,
              proposedMeaning: text(document.querySelector("[data-quiz-true-false-meaning]")),
            };
          });
          const answerKey = `${answerContext.cardTerm}\u0000${questionType ?? ""}`;
          if (questionType === "text") {
            const answerInput = page.locator('[data-quiz-question-content="text"] input[type="text"]');
            if (!await answerInput.isVisible().catch(() => false) || !answerContext.cardTerm) break;
            await answerInput.fill(answerContext.cardTerm);
            await page.locator('[data-quiz-question-content="text"] button').first().click({ timeout: 5_000 });
          } else if (selector && await page.locator(selector).first().isVisible().catch(() => false)) {
            const normalize = (value) => value.normalize("NFKC").trim().toLocaleLowerCase().replace(/\s+/gu, " ");
            const options = await page.locator(selector).evaluateAll((buttons) => buttons.map((button) => ({
            value: button.getAttribute(button.getAttributeNames().find((name) => name.startsWith("data-quiz-") && name.endsWith("-option")) ?? "") ?? "",
            text: button.textContent?.trim() ?? "",
            image: button.querySelector("img")?.getAttribute("src") ?? null,
            isCorrect: button.getAttribute("data-quiz-word-type") === "correct",
          })));
            let correctValue = learnedCorrectAnswers.get(answerKey)
              ?? options.find((option) => option.isCorrect)?.value
              ?? null;
            const normalizedTerm = normalize(answerContext.cardTerm);
            const normalizedTranslation = normalize(answerContext.cardTranslation.split(",")[0] ?? "");
            if (questionType === "true-false" && answerContext.cardTranslation) {
              const proposedMeaning = answerContext.proposedMeaning.match(/=\s*([^\n]+)/u)?.[1] ?? "";
              const proposed = normalize(proposedMeaning);
              const actual = normalize(answerContext.cardTranslation);
              const matchesActual = proposed.length > 0
                && (actual === proposed || actual.split(",").some((meaning) => normalize(meaning) === proposed));
              correctValue = matchesActual ? "true" : "false";
            } else if (questionType === "choice") {
              correctValue = options.find((option) => normalize(option.value) === normalizedTranslation)?.value ?? correctValue;
            } else if (questionType === "listening" || questionType === "sentence-completion") {
              correctValue = options.find((option) => normalize(option.value) === normalizedTerm)?.value ?? correctValue;
            } else if (questionType === "group" && answerContext.cardGroupImage) {
              correctValue = options.find((option) => option.image?.endsWith(answerContext.cardGroupImage.split("/").pop()))?.value ?? correctValue;
            }
            const optionIndex = correctValue
              ? options.findIndex((option) => option.value === correctValue)
              : -1;
            learnFlow.answerAttempts.push({
              questionType,
              cardTerm: answerContext.cardTerm,
              cardTranslation: answerContext.cardTranslation,
              proposedMeaning: answerContext.proposedMeaning,
              selectedAnswer: optionIndex >= 0 ? options[optionIndex]?.value ?? null : options[0]?.value ?? null,
            });
            const answerButton = page.locator(selector).nth(optionIndex >= 0 ? optionIndex : 0);
            try {
              await answerButton.click({ timeout: 5_000 });
            } catch (clickError) {
              // On Android WebView the answer can synchronously open the
              // feedback panel before Playwright finishes its pointer-action
              // bookkeeping. If pointer dispatch did not register, use the
              // button's DOM click handler, then require visible app feedback.
              let registeredFeedback = await Promise.race([
                answerButton.getAttribute("data-quiz-answer-feedback")
                  .then((value) => value === "correct" || value === "incorrect")
                  .catch(() => false),
                page.locator("[data-quiz-mobile-feedback-next]:visible")
                  .waitFor({ state: "visible", timeout: 20_000 })
                  .then(() => true)
                  .catch(() => false),
              ]);
              if (!registeredFeedback) {
                await answerButton.evaluate((button) => {
                  if (button instanceof HTMLButtonElement && !button.disabled) button.click();
                }).catch(() => undefined);
                registeredFeedback = await Promise.race([
                  answerButton.getAttribute("data-quiz-answer-feedback")
                    .then((value) => value === "correct" || value === "incorrect")
                    .catch(() => false),
                  page.locator("[data-quiz-mobile-feedback-next]:visible")
                    .waitFor({ state: "visible", timeout: 12_000 })
                    .then(() => true)
                    .catch(() => false),
                ]);
              }
              if (!registeredFeedback) throw clickError;
            }
          } else {
            break;
          }

          learnFlow.answeredQuestionCount += 1;
          const mobileContinue = page.locator("[data-quiz-mobile-feedback-next]");
          const desktopContinue = page.locator("[data-quiz-next-button]:visible").first();
          const answerProgressReveal = page.locator("[data-quiz-card-progress-reveal]:visible").first();
          const feedbackReady = await Promise.race([
            mobileContinue.waitFor({ state: "visible", timeout: 12_000 }).then(() => "mobile").catch(() => null),
            desktopContinue.waitFor({ state: "visible", timeout: 12_000 }).then(() => "desktop").catch(() => null),
            answerProgressReveal.waitFor({ state: "visible", timeout: 12_000 }).then(() => "progress").catch(() => null),
            resultView.waitFor({ state: "visible", timeout: 12_000 }).then(() => "result").catch(() => null),
          ]);
          if (selector) {
            const correctButton = page.locator(`${selector}[data-quiz-answer-feedback="correct"]`).first();
            const correctAttribute = await correctButton.evaluate((button) => button.getAttributeNames()).catch(() => []);
            const optionAttribute = correctAttribute.find((name) => name.startsWith("data-quiz-") && name.endsWith("-option"));
            const revealedCorrectValue = optionAttribute
              ? await correctButton.getAttribute(optionAttribute).catch(() => null)
              : null;
            if (revealedCorrectValue && answerContext.cardTerm) {
              learnedCorrectAnswers.set(`${answerContext.cardTerm}\u0000${questionType}`, revealedCorrectValue);
            }
          }
          if (feedbackReady === "mobile") await mobileContinue.evaluate((button) => button.click());
          else if (feedbackReady === "desktop") await desktopContinue.evaluate((button) => button.click());
          else if (feedbackReady === "progress") continue;
          else if (feedbackReady === "result") break;
          else break;

          await resultView.waitFor({ state: "visible", timeout: 12_000 }).catch(() => undefined);
        }

        const resultMessage = page.locator("[data-quiz-result-message-view]");
        learnFlow.resultMessageVisible = await resultMessage.waitFor({ state: "visible", timeout: 5_000 })
          .then(() => true)
          .catch(() => false);
        if (learnFlow.resultMessageVisible) {
          const resultMessageContinue = resultMessage.locator("[data-quiz-result-message-continue]");
          await page.waitForFunction(() => {
            const button = document.querySelector("[data-quiz-result-message-continue]");
            return button instanceof HTMLButtonElement && !button.disabled;
          }, undefined, { timeout: 10_000 });
          try {
            await resultMessageContinue.click({ timeout: 5_000 });
          } catch {
            const finishedTitle = page.locator("[data-result-finished-title]");
            const alreadyFinished = await finishedTitle.isVisible().catch(() => false);
            if (!alreadyFinished) {
              learnFlow.resultMessageDomClickFallback = true;
              await resultMessageContinue.evaluate((button) => {
                if (button instanceof HTMLButtonElement && !button.disabled) button.click();
              }).catch(() => undefined);
            }
          }
          await page.locator("[data-result-finished-title]").waitFor({ state: "visible", timeout: 10_000 });
          learnFlow.resultMessageContinued = true;
        }

        const repetitionIntro = page.locator("[data-quiz-word-repetition-intro]");
        learnFlow.repetitionIntroSeen = await repetitionIntro.isVisible().catch(() => false);
        const repetitionScreen = page.locator("[data-quiz-word-repetition]");
        const repetitionScreenVisible = await repetitionScreen.isVisible().catch(() => false)
          || await repetitionScreen.waitFor({ state: "visible", timeout: 20_000 })
            .then(() => true)
            .catch(() => false);
        if (repetitionScreenVisible) {
          const repetitionComplete = page.locator("[data-quiz-word-repetition-complete]");
          if (await repetitionComplete.isVisible().catch(() => false)) {
            await repetitionComplete.click({ timeout: 5_000 });
            learnFlow.repetitionCardCompleted = true;
          }
        }

        const completionProgress = page.locator("[data-quiz-completion-progress]");
        learnFlow.completionProgressVisible = await completionProgress.waitFor({ state: "visible", timeout: 20_000 })
          .then(() => true)
          .catch(() => false);
        if (learnFlow.completionProgressVisible) {
          await resultView.waitFor({ state: "visible", timeout: 20_000 }).catch(() => undefined);
        }
        learnFlow.quizCompletionVisible = await resultView.isVisible().catch(() => false);
        learnFlow.quizResultStage = learnFlow.quizCompletionVisible
          ? await resultView.getAttribute("data-quiz-result-stage").catch(() => null)
          : null;
      }
    }
  }
  learnFlow.route = await page.evaluate(() => `${location.pathname}${location.search}`);
  const quizPerformance = await page.evaluate((startedAt) => ({
    resources: performance.getEntriesByType("resource")
      .map((entry) => {
        const url = new URL(entry.name, location.href);
        return {
          path: url.pathname,
          durationMs: Math.round(entry.duration),
          responseStartMs: Math.round(entry.responseStart),
          responseEndMs: Math.round(entry.responseEnd),
          transferSize: entry.transferSize,
        };
      })
      .filter((entry) => entry.path.includes("/_vite-poc/assets/")
        && /quiz|worker|catalog|card-definitions/i.test(entry.path)),
    longTasks: (window.__foxiesDeckAndroidQuizLongTasks ?? [])
      .filter((entry) => entry.startTime >= startedAt)
      .map((entry) => ({ startOffsetMs: Math.round(entry.startTime - startedAt), durationMs: Math.round(entry.duration) })),
    workers: window.__foxiesDeckAndroidQuizWorkers ?? [],
  }), quizPrepStartedAt);
  learnFlow.quizPreparationResources = quizPerformance.resources;
  learnFlow.longTasksDuringQuizPrep = quizPerformance.longTasks;
  learnFlow.quizWorkerTimings = quizPerformance.workers;
  learnFlow.mockedPracticeAttempts = syntheticAttempts.map((attempt) => ({
    cardId: attempt.cardId,
    selectedAnswer: attempt.selectedAnswer,
    correctAnswer: attempt.correctAnswer,
    isCorrect: attempt.isCorrect,
  }));
  learnFlow.domStateBeforeLeavingQuiz = await page.evaluate(() => {
    const visible = (selector) => Array.from(document.querySelectorAll(selector))
      .filter((element) => element.getClientRects().length)
      .map((element) => ({
        tag: element.tagName.toLowerCase(),
        text: element.textContent?.trim().slice(0, 180) ?? "",
        className: typeof element.className === "string" ? element.className : "",
        attributes: Array.from(element.attributes).filter((attribute) => attribute.name.startsWith("data-"))
          .reduce((result, attribute) => ({ ...result, [attribute.name]: attribute.value }), {}),
      }));
    return {
      route: `${location.pathname}${location.search}`,
      question: visible("[data-quiz-question-content]"),
      feedback: visible("[data-quiz-mobile-feedback]"),
      feedbackButton: visible("[data-quiz-mobile-feedback-next]"),
      progressReveal: visible("[data-quiz-card-progress-reveal]"),
      completion: visible("[data-quiz-completion-progress]"),
      result: visible("[data-quiz-result-view]"),
      card: visible("[data-quiz-mobile-card]"),
      bodyText: document.body.innerText.slice(-1000),
    };
  });
  await page.screenshot({ path: quizStateScreenshotPath, fullPage: false });

  // Run the batch-add regression after the one-card quiz attempt so this
  // scenario cannot change the quiz fixture by adding a second active card.
  await page.goto(appUrl, { waitUntil: "domcontentloaded", timeout: 25_000 });
  await page.locator('[data-tutorial-target="landing-draw-cards"]').waitFor({ state: "visible", timeout: 15_000 });
  const returningAccountButton = page.locator('button[aria-haspopup="menu"]').first();
  await returningAccountButton.waitFor({ state: "visible", timeout: 10_000 });
  await returningAccountButton.click();
  await page.getByText(email, { exact: true }).waitFor({ state: "visible", timeout: 10_000 });
  await page.keyboard.press("Escape");
  await page.getByText(email, { exact: true }).waitFor({ state: "hidden", timeout: 5_000 }).catch(() => undefined);

  // Verify an actual right-swipe, its asynchronous inventory write and the
  // user/language-scoped local tier-history side effect on the Android WebView.
  await page.locator('[data-tutorial-target="landing-draw-cards"]').click();
  const swipeAcceptanceLayer = page.locator('[data-tutorial-layer="draw-cards"]');
  await swipeAcceptanceLayer.waitFor({ state: "visible", timeout: 10_000 });
  // The first-open hint demo owns the card for about five seconds; let it
  // finish before generating a real pointer gesture.
  await page.waitForTimeout(5_500);
  await page.waitForFunction(() => {
    const layer = document.querySelector('[data-tutorial-layer="draw-cards"]');
    const card = layer?.querySelector("[data-card-swipe-card]");
    return Boolean(card && !card.classList.contains("pointer-events-none"));
  }, undefined, { timeout: 15_000 });
  const swipeCard = swipeAcceptanceLayer.locator("[data-card-swipe-card]");
  landingCardActions.swipeCardTier = await swipeCard.locator('[data-testid="card-tier-badge"]').textContent();
  const swipeCardBox = await swipeCard.boundingBox();
  if (swipeCardBox) {
    const startX = swipeCardBox.x + swipeCardBox.width / 2;
    const startY = swipeCardBox.y + swipeCardBox.height / 2;
    const swipeAddResponse = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.origin === appOrigin
        && url.pathname === "/api/mobile/v1/mutate"
        && response.request().method() === "POST";
    }, { timeout: 15_000 });
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + 180, startY, { steps: 8 });
    await page.mouse.up();
    const swipeResponse = await swipeAddResponse;
    const swipeMutation = swipeResponse.request().postDataJSON();
    landingCardActions.swipeCardSourceKey = swipeMutation.sourceKey ?? null;
    landingCardActions.swipeMutationObserved = swipeMutation.operation === "add_card"
      && typeof swipeMutation.sourceKey === "string";
    if (landingCardActions.swipeCardSourceKey) {
      landingCardActions.swipeCardPersistedLocally = await page.waitForFunction((sourceKey) => {
        try {
          const persisted = JSON.parse(localStorage.getItem("foxiesdeck:v3") ?? "null");
          return Array.isArray(persisted?.state?.cards)
            && persisted.state.cards.some((card) => card.cardId === sourceKey && card.status === "active");
        } catch {
          return false;
        }
      }, landingCardActions.swipeCardSourceKey, { timeout: 10_000 }).then(() => true).catch(() => false);
      landingCardActions.swipeTierBehaviorRecorded = await page.waitForFunction(({ ownerId, tier }) => {
        try {
          const key = `foxiesdeck:card-swipe-tier-behavior:v1:${encodeURIComponent(ownerId)}:de`;
          const stored = JSON.parse(localStorage.getItem(key) ?? "null");
          return stored?.version === 1 && stored.recentAddedTiers?.at(-1) === tier;
        } catch {
          return false;
        }
      }, { ownerId: userId, tier: landingCardActions.swipeCardTier }, { timeout: 5_000 }).then(() => true).catch(() => false);
    }
  }
  await swipeAcceptanceLayer.locator("button[data-mobile-back-close]").click();
  await swipeAcceptanceLayer.waitFor({ state: "hidden", timeout: 5_000 }).catch(() => undefined);

  await page.locator('[data-tutorial-target="landing-card-groups"]').click();
  const groupsLayer = page.locator('[data-tutorial-layer="card-groups"]');
  landingCardActions.groupsOverlayOpened = await groupsLayer.waitFor({ state: "visible", timeout: 10_000 })
    .then(() => true)
    .catch(() => false);
  if (landingCardActions.groupsOverlayOpened) {
    const firstGroup = groupsLayer.locator("article").first();
    const expandGroup = firstGroup.locator('button[aria-expanded]').first();
    await expandGroup.click();
    landingCardActions.groupExpanded = await expandGroup.getAttribute("aria-expanded") === "true";
    const addCardButton = firstGroup.locator('button[aria-label$="Add to cards"]').first();
    const addGroupCardResponse = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.origin === appOrigin
        && url.pathname === "/api/mobile/v1/mutate"
        && response.request().method() === "POST";
    }, { timeout: 15_000 });
    if (await addCardButton.isVisible().catch(() => false)) {
      landingCardActions.groupCardSourceKey = await addCardButton.getAttribute("aria-label");
      await addCardButton.click();
      const batchResponse = await addGroupCardResponse;
      landingCardActions.batchMutationObserved = batchResponse.request().postDataJSON().operation === "add_cards"
        && inventoryBatchMutation?.operation === "add_cards"
        && Array.isArray(inventoryBatchMutation.sourceKeys)
        && inventoryBatchMutation.sourceKeys.length === 1;
      const persistedSourceKey = inventoryBatchMutation?.sourceKeys?.[0] ?? null;
      landingCardActions.groupCardPersistedLocally = typeof persistedSourceKey === "string"
        && await page.waitForFunction((sourceKey) => {
          try {
            const persisted = JSON.parse(localStorage.getItem("foxiesdeck:v3") ?? "null");
            return Array.isArray(persisted?.state?.cards)
              && persisted.state.cards.some((card) => card.cardId === sourceKey && card.status === "active");
          } catch {
            return false;
          }
        }, persistedSourceKey, { timeout: 10_000 }).then(() => true).catch(() => false);
    } else {
      await addGroupCardResponse.catch(() => undefined);
    }
    await groupsLayer.locator("button[data-mobile-back-close]").click();
    await groupsLayer.waitFor({ state: "hidden", timeout: 5_000 }).catch(() => undefined);
  }

  // Exercise the owned-card podium's real gem-confirmed remove action against
  // the synthetic API fixture, then verify both the mock server and local store
  // reconcile the same source key.
  const cardRemoval = {
    podiumOpened: false,
    removeActionEnabled: false,
    confirmationOpened: false,
    mutationObserved: false,
    serverInventoryUpdated: false,
    localInventoryUpdated: false,
    gemBalanceDebited: false,
    sourceKey: null,
  };
  await page.setViewportSize(originalViewport);
  await page.locator("#main-content").waitFor({ state: "visible", timeout: 15_000 });
  const cardCenterToggle = page.locator('[data-tutorial-target="landing-card-center"]');
  await cardCenterToggle.waitFor({ state: "visible", timeout: 10_000 });
  if (await cardCenterToggle.getAttribute("aria-expanded") !== "true") {
    await cardCenterToggle.click({ position: { x: 64, y: 28 } });
  }
  await page.locator("[data-mobile-card-filters]").waitFor({ state: "visible", timeout: 10_000 });
  const ownedCard = page.locator("[data-mobile-vocabulary-card]").first();
  await ownedCard.waitFor({ state: "visible", timeout: 10_000 });
  await ownedCard.click();
  const podium = page.locator("[data-mobile-card-podium-overlay]");
  cardRemoval.podiumOpened = await podium.waitFor({ state: "visible", timeout: 10_000 }).then(() => true).catch(() => false);
  if (cardRemoval.podiumOpened) {
    const removeButton = podium.locator("[data-card-gem-actions] button").first();
    cardRemoval.removeActionEnabled = await removeButton.isEnabled().catch(() => false);
    if (cardRemoval.removeActionEnabled) {
      await removeButton.click();
      const confirmation = page.locator('[role="alertdialog"]');
      cardRemoval.confirmationOpened = await confirmation.waitFor({ state: "visible", timeout: 5_000 })
        .then(() => true)
        .catch(() => false);
      if (cardRemoval.confirmationOpened) {
        const removeResponse = page.waitForResponse((response) => {
          const url = new URL(response.url());
          return url.origin === appOrigin
            && url.pathname === "/api/mobile/v1/mutate"
            && response.request().method() === "POST";
        }, { timeout: 15_000 });
        await confirmation.locator("button").nth(1).click();
        const response = await removeResponse;
        const mutation = response.request().postDataJSON();
        cardRemoval.sourceKey = mutation.sourceKey ?? null;
        cardRemoval.mutationObserved = response.ok()
          && mutation.operation === "gem_card_action"
          && mutation.action === "remove"
          && gemCardRemovalMutation?.sourceKey === mutation.sourceKey;
        cardRemoval.serverInventoryUpdated = typeof mutation.sourceKey === "string"
          && !syntheticInventory.some((card) => card.cardId === mutation.sourceKey);
        cardRemoval.localInventoryUpdated = typeof mutation.sourceKey === "string"
          && await page.waitForFunction((sourceKey) => {
            try {
              const persisted = JSON.parse(localStorage.getItem("foxiesdeck:v3") ?? "null");
              return Array.isArray(persisted?.state?.cards)
                && !persisted.state.cards.some((card) => card.cardId === sourceKey);
            } catch {
              return false;
            }
          }, mutation.sourceKey, { timeout: 10_000 }).then(() => true).catch(() => false);
        cardRemoval.gemBalanceDebited = profile.blueGems === 60
          && response.status() === 200
          && response.request().postDataJSON().action === "remove";
        await podium.locator("button[data-mobile-back-close]").click();
        await podium.waitFor({ state: "hidden", timeout: 5_000 }).catch(() => undefined);
        if (await cardCenterToggle.getAttribute("aria-expanded") === "true") {
          await cardCenterToggle.click({ position: { x: 64, y: 28 } });
        }
      }
    }
  }

  const customCardCreation = {
    sheetOpened: false,
    generationRequested: false,
    previewVisible: false,
    createRequestObserved: false,
    createRequestMapped: false,
    inventoryPersistedLocally: false,
    cardVisibleInLandingCollection: false,
    sourceKey: null,
  };
  await page.locator('[data-tutorial-target="landing-create-card"]').click();
  const customCardSheet = page.locator('[data-tutorial-layer="custom-card"]');
  customCardCreation.sheetOpened = await customCardSheet.waitFor({ state: "visible", timeout: 10_000 })
    .then(() => true)
    .catch(() => false);
  if (customCardCreation.sheetOpened) {
    const termInput = customCardSheet.locator("#mobile-custom-term");
    await termInput.fill("Floxivitebeispielwort");
    const generationResponsePromise = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.origin === appOrigin
        && url.pathname === "/api/mobile/v1/cards/generate"
        && response.request().method() === "POST";
    }, { timeout: 10_000 });
    await customCardSheet.locator("#mobile-custom-term + button").click();
    const generationResponse = await generationResponsePromise;
    customCardCreation.generationRequested = generationResponse.ok()
      && customCardGenerationRequest?.term === "Floxivitebeispielwort"
      && customCardGenerationRequest?.targetLanguage === "de";

    const previewAddButton = page.locator('[data-create-card-preview-item="add"]');
    customCardCreation.previewVisible = await previewAddButton.waitFor({ state: "visible", timeout: 10_000 })
      .then(() => true)
      .catch(() => false);
    if (customCardCreation.previewVisible) {
      await page.waitForFunction(() => {
        const button = document.querySelector('[data-create-card-preview-item="add"]');
        return button instanceof HTMLButtonElement && !button.disabled;
      }, undefined, { timeout: 10_000 });
      const creationResponsePromise = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.origin === appOrigin
          && url.pathname === "/api/mobile/v1/custom-card"
          && response.request().method() === "POST";
      }, { timeout: 15_000 });
      await previewAddButton.click();
      const creationResponse = await creationResponsePromise;
      customCardCreation.sourceKey = customCardCreationRequest?.term === "Vitebeispielwort"
        ? syntheticInventory.find((card) => card.cardId.includes(":synthetic-vite-card"))?.cardId ?? null
        : null;
      customCardCreation.createRequestObserved = creationResponse.ok()
        && typeof customCardCreationRequest === "object"
        && customCardCreationRequest?.term === "Vitebeispielwort"
        && customCardCreationRequest?.language === "de"
        && customCardCreationRequest?.tier === "A1";
      customCardCreation.createRequestMapped = apiPaths.includes("/api/mobile/v1/cards/generate")
        && apiPaths.includes("/api/mobile/v1/custom-card");
      customCardCreation.inventoryPersistedLocally = Boolean(customCardCreation.sourceKey)
        && await page.waitForFunction((sourceKey) => {
          try {
            const persisted = JSON.parse(localStorage.getItem("foxiesdeck:v3") ?? "null");
            return Array.isArray(persisted?.state?.cards)
              && persisted.state.cards.some((card) => card.cardId === sourceKey && card.status === "active")
              && !persisted.state.cards.some((card) => card.cardId.startsWith("pending-custom:"));
          } catch {
            return false;
          }
        }, customCardCreation.sourceKey, { timeout: 10_000 }).then(() => true).catch(() => false);
      await customCardSheet.locator("button[data-mobile-back-close]").click();
      await customCardSheet.waitFor({ state: "hidden", timeout: 5_000 }).catch(() => undefined);
      await cardCenterToggle.click({ position: { x: 64, y: 28 } });
      await page.locator("[data-mobile-card-filters]").waitFor({ state: "visible", timeout: 10_000 });
      const customCardInCollection = page.locator("[data-mobile-vocabulary-card]").filter({ hasText: "Vitebeispielwort" }).first();
      customCardCreation.cardVisibleInLandingCollection = await customCardInCollection.waitFor({ state: "visible", timeout: 10_000 })
        .then(() => true)
        .catch(() => false);
    }
  }

  const offlineRetry = {
    draftRestoredAfterLostResponse: false,
    stableIdempotencyKeyReused: false,
    retrySucceeded: false,
    oneServerInventoryRow: false,
    durableInventoryPersistedLocally: false,
    draftRemovedAfterConfirmation: false,
    draftId: offlineRetryDraftId,
  };
  await page.evaluate(async ({ profileId, draftId, generated }) => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open("foxiesdeck-offline-v1", 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      if (!database.objectStoreNames.contains("drafts")) throw new Error("offline_drafts_store_missing");
      const draft = {
        id: draftId,
        noteId: `note-${draftId}`,
        sourceProfileId: profileId,
        storageProfileId: profileId,
        targetLanguage: generated.language,
        generated,
        createdAt: new Date().toISOString(),
      };
      const transaction = database.transaction("drafts", "readwrite");
      transaction.objectStore("drafts").put({
        key: `${profileId}:${draftId}`,
        profileId,
        draft,
        createdAt: draft.createdAt,
      });
      await new Promise((resolve, reject) => {
        transaction.oncomplete = resolve;
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      });
    } finally {
      database.close();
    }
    window.dispatchEvent(new Event("focus"));
  }, { profileId: userId, draftId: offlineRetryDraftId, generated: offlineRetryGeneratedCard });
  const offlineRetryOverlay = page.locator("[data-offline-note-conversion-overlay]");
  await offlineRetryOverlay.waitFor({ state: "visible", timeout: 15_000 });
  const offlineRetryCard = page.locator('[data-offline-generated-draft="de"]');
  await offlineRetryCard.waitFor({ state: "visible", timeout: 15_000 });
  const firstOfflineCreateResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.origin === appOrigin
      && url.pathname === "/api/mobile/v1/cards/offline-create"
      && response.request().method() === "POST";
  }, { timeout: 20_000 }).then((response) => ({ response }), (error) => ({ error }));
  await offlineRetryCard.locator("button[aria-busy]").click();
  const firstOfflineCreateResult = await firstOfflineCreateResponse;
  if ("error" in firstOfflineCreateResult) throw firstOfflineCreateResult.error;
  const firstOfflineCreate = firstOfflineCreateResult.response;
  await offlineRetryOverlay.waitFor({ state: "visible", timeout: 10_000 });
  await page.waitForFunction((draftId) => {
    const draft = document.querySelector('[data-offline-generated-draft="de"]');
    return Boolean(draft?.textContent?.includes("Retrybeispielwort")) && draftId.length > 0;
  }, offlineRetryDraftId, { timeout: 10_000 });
  offlineRetry.draftRestoredAfterLostResponse = firstOfflineCreate.status() === 503
    && offlineRetryResponseDropped
    && offlineRetryRequestKeys.length === 1
    && await page.evaluate(async ({ profileId, draftId }) => {
      const database = await new Promise((resolve, reject) => {
        const request = indexedDB.open("foxiesdeck-offline-v1", 1);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        const request = database.transaction("drafts", "readonly")
          .objectStore("drafts")
          .get(`${profileId}:${draftId}`);
        const record = await new Promise((resolve, reject) => {
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        return record?.draft?.pendingAdd === false;
      } finally {
        database.close();
      }
    }, { profileId: userId, draftId: offlineRetryDraftId }).catch(() => false);
  const secondOfflineCreateResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.origin === appOrigin
      && url.pathname === "/api/mobile/v1/cards/offline-create"
      && response.request().method() === "POST";
  }, { timeout: 20_000 }).then((response) => ({ response }), (error) => ({ error }));
  await offlineRetryCard.locator("button[aria-busy]").click();
  const secondOfflineCreateResult = await secondOfflineCreateResponse;
  if ("error" in secondOfflineCreateResult) throw secondOfflineCreateResult.error;
  const secondOfflineCreate = secondOfflineCreateResult.response;
  const retriedSourceKey = `custom:${userId}:offline:${offlineRetryDraftId}`;
  offlineRetry.stableIdempotencyKeyReused = offlineRetryRequestKeys.length === 2
    && offlineRetryRequestKeys[0] === offlineRetryDraftId
    && offlineRetryRequestKeys[1] === offlineRetryDraftId;
  offlineRetry.retrySucceeded = secondOfflineCreate.status() === 200 && offlineRetrySucceeded;
  offlineRetry.oneServerInventoryRow = syntheticInventory.filter((card) => card.cardId === retriedSourceKey).length === 1;
  offlineRetry.durableInventoryPersistedLocally = await page.waitForFunction((sourceKey) => {
    try {
      const persisted = JSON.parse(localStorage.getItem("foxiesdeck:v3") ?? "null");
      return persisted?.state?.cards?.some((card) => card.cardId === sourceKey && card.status === "active") ?? false;
    } catch {
      return false;
    }
  }, retriedSourceKey, { timeout: 10_000 }).then(() => true).catch(() => false);
  offlineRetry.draftRemovedAfterConfirmation = await page.waitForFunction(async ({ profileId, draftId }) => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open("foxiesdeck-offline-v1", 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const request = database.transaction("drafts", "readonly")
        .objectStore("drafts")
        .get(`${profileId}:${draftId}`);
      const record = await new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      return record === undefined;
    } finally {
      database.close();
    }
  }, { profileId: userId, draftId: offlineRetryDraftId }, { timeout: 10_000 }).then(() => true).catch(() => false);

  await page.screenshot({ path: screenshotPath, fullPage: false });

  report = {
    mode: launchIsolatedBrowser
      ? "isolated-playwright-browser-local-vite-with-synthetic-auth-and-mocked-backend"
      : appOrigin === "https://www.foxiesdeck.com"
      ? "android-webview-local-vite-with-synthetic-auth-and-mocked-backend"
      : "local-vite-browser-with-synthetic-auth-and-mocked-backend",
    appPath: "/_vite-poc/",
    routeTestViewport: originalViewport,
    landingReadyMs,
    landingNavigationTiming,
    landingReadinessMilestones,
    landingVisible,
    authenticatedAccountMenuVisible,
    viteEntryScriptUrl: await page.evaluate(() => Array.from(document.scripts)
      .map((script) => script.src)
      .find((src) => new URL(src, location.href).pathname.startsWith("/_vite-poc/assets/index-")) ?? null),
    mockedProfileRequest: profileRequestMocked,
    landingCardActions,
    inventoryAdd,
    cardRemoval,
    customCardCreation,
    offlineRetry,
    learnFlow,
    routeTransitions: [...new Set(routeTransitions)],
    apiPaths: [...new Set(apiPaths)].sort(),
    pageErrors,
    screenshotPath: path.relative(root, screenshotPath),
    quizStateScreenshotPath: path.relative(root, quizStateScreenshotPath),
    pass: pageErrors.length === 0
      && profileRequestMocked
      && landingVisible
      && authenticatedAccountMenuVisible
      && landingCardActions.cardCenterOpened
      && landingCardActions.drawOverlayOpened
      && landingCardActions.swipeMutationObserved
      && landingCardActions.swipeCardPersistedLocally
      && landingCardActions.swipeTierBehaviorRecorded
      && landingCardActions.customCardFormOpened
      && landingCardActions.groupsOverlayOpened
      && landingCardActions.groupExpanded
      && landingCardActions.batchMutationObserved
      && landingCardActions.groupCardPersistedLocally
      && inventoryAdd.mutationObserved
      && inventoryAdd.localInventoryPersisted
      && inventoryAdd.routeAfterNavigation === "/_vite-poc/my-cards"
      && inventoryAdd.cardVisibleAfterNavigation
      && cardRemoval.podiumOpened
      && cardRemoval.removeActionEnabled
      && cardRemoval.confirmationOpened
      && cardRemoval.mutationObserved
      && cardRemoval.serverInventoryUpdated
      && cardRemoval.localInventoryUpdated
      && cardRemoval.gemBalanceDebited
      && customCardCreation.sheetOpened
      && customCardCreation.generationRequested
      && customCardCreation.previewVisible
      && customCardCreation.createRequestObserved
      && customCardCreation.createRequestMapped
      && customCardCreation.inventoryPersistedLocally
      && customCardCreation.cardVisibleInLandingCollection
      && offlineRetry.draftRestoredAfterLostResponse
      && offlineRetry.stableIdempotencyKeyReused
      && offlineRetry.retrySucceeded
      && offlineRetry.oneServerInventoryRow
      && offlineRetry.durableInventoryPersistedLocally
      && offlineRetry.draftRemovedAfterConfirmation
      && learnFlow.startLearningEnabled
      && learnFlow.route?.startsWith("/_vite-poc/learn")
      && learnFlow.presentationSelectionVisible
      && learnFlow.countSelectionVisible
      && learnFlow.quizQuestionVisible
      && learnFlow.answeredQuestionCount > 0
      && (!learnFlow.resultMessageVisible || learnFlow.resultMessageContinued)
      && (learnFlow.completionProgressVisible || learnFlow.resultMessageContinued)
      && learnFlow.quizCompletionVisible
      && learnFlow.quizResultStage === "summary"
      && Boolean(learnFlow.questionType)
      && Boolean(await page.evaluate(() => Array.from(document.scripts)
        .map((script) => new URL(script.src, location.href).pathname)
        .some((pathname) => pathname.endsWith("/main.tsx")
          || pathname.startsWith("/_vite-poc/assets/index-")))),
  };
  }
  }
} catch (error) {
  const testPageState = {
    closed: testPage?.isClosed() ?? null,
    url: testPage && !testPage.isClosed() ? testPage.url() : null,
    pageCount: testContext?.pages().length ?? null,
    browserConnected: browser?.isConnected() ?? null,
  };
  const failureDiagnostics = await testPage?.evaluate((requestedSurfaceTest) => {
    const profileCaches = Object.keys(localStorage)
      .filter((key) => key.startsWith("foxiesdeck:auth-profile:v1:"))
      .map((key) => {
        try {
          return {
            displayName: JSON.parse(localStorage.getItem(key) ?? "null")?.profile?.displayName ?? null,
            syntheticProfile: JSON.parse(localStorage.getItem(key) ?? "null")?.profile?.displayName === "Foxy Android Test",
          };
        } catch {
          return { displayName: null, syntheticProfile: false };
        }
      });
    return {
      route: `${location.pathname}${location.search}`,
      viewport: {
        innerWidth: window.innerWidth,
        innerHeight: window.innerHeight,
        screenWidth: window.screen.width,
        screenHeight: window.screen.height,
        devicePixelRatio: window.devicePixelRatio,
      },
      landingVisible: Boolean(document.querySelector("[data-mobile-landing-dashboard]")),
      readinessDiagnostics: (() => {
        const navigation = performance.getEntriesByType("navigation")[0];
        const dashboard = document.querySelector("[data-mobile-landing-dashboard]");
        const accountAction = document.querySelector('button[aria-haspopup="menu"]');
        const metrics = (element) => {
          if (!element) return null;
          const rect = element.getBoundingClientRect();
          const style = getComputedStyle(element);
          return { display: style.display, visibility: style.visibility, opacity: style.opacity, rect: rect.toJSON() };
        };
        return {
          documentReadyState: document.readyState,
          documentElapsedMs: Math.round(performance.now()),
          domInteractiveMs: navigation ? Math.round(navigation.domInteractive) : null,
          domContentLoadedMs: navigation ? Math.round(navigation.domContentLoadedEventEnd) : null,
          nativeLandingReadySignal: window.__foxiesDeckNativeLandingReady === true,
          authGatewayPresent: Boolean(document.querySelector("[data-mobile-auth-gateway]")),
          dashboard: metrics(dashboard),
          accountAction: metrics(accountAction),
        };
      })(),
      dashboardLayout: (() => {
        const element = document.querySelector("[data-mobile-landing-dashboard]");
        if (!element) return null;
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return {
          display: style.display,
          visibility: style.visibility,
          opacity: style.opacity,
          rect: rect.toJSON(),
          parentDisplay: element.parentElement ? getComputedStyle(element.parentElement).display : null,
          mainContentDisplay: getComputedStyle(document.querySelector("#main-content") ?? document.body).display,
          authGatewayCount: document.querySelectorAll("[data-mobile-auth-gateway]").length,
        };
      })(),
      askComposerLayout: requestedSurfaceTest === "ask-chat-touch" ? (() => {
        const describe = (element) => {
          const rect = element.getBoundingClientRect();
          const style = getComputedStyle(element);
          return {
            tagName: element.tagName,
            className: typeof element.className === "string" ? element.className : "",
            display: style.display,
            visibility: style.visibility,
            opacity: style.opacity,
            rect: rect.toJSON(),
            clientRects: Array.from(element.getClientRects(), (item) => item.toJSON()),
          };
        };
        const composers = Array.from(document.querySelectorAll('[data-chat-composer="bottom"]'));
        const textareas = Array.from(document.querySelectorAll('[data-chat-composer="bottom"] textarea'));
        const textarea = textareas[0] ?? null;
        const rect = textarea?.getBoundingClientRect();
        const hit = rect && rect.width > 0 && rect.height > 0
          ? document.elementFromPoint(rect.left + Math.min(90, rect.width / 2), rect.top + rect.height / 2)
          : null;
        return {
          viewport: { innerWidth: window.innerWidth, innerHeight: window.innerHeight, scrollX, scrollY },
          visualViewport: window.visualViewport ? {
            width: window.visualViewport.width,
            height: window.visualViewport.height,
            offsetLeft: window.visualViewport.offsetLeft,
            offsetTop: window.visualViewport.offsetTop,
            pageLeft: window.visualViewport.pageLeft,
            pageTop: window.visualViewport.pageTop,
            scale: window.visualViewport.scale,
          } : null,
          documentWidth: document.documentElement.scrollWidth,
          composerCount: composers.length,
          textareas: textareas.map(describe),
          composers: composers.map(describe),
          hitTarget: hit ? describe(hit) : null,
        };
      })() : null,
      networkEstimate: (() => {
        const connection = navigator.connection ?? navigator.mozConnection ?? navigator.webkitConnection;
        return {
          online: navigator.onLine,
          effectiveType: connection?.effectiveType ?? null,
          downlink: connection?.downlink ?? null,
          rtt: connection?.rtt ?? null,
          slowPromptVisible: document.body.innerText.includes("Your internet connection is slow"),
        };
      })(),
      drawCardTargets: Array.from(document.querySelectorAll('[data-tutorial-target="landing-draw-cards"]')).map((element) => ({
        visible: Boolean(element.getClientRects().length),
        display: getComputedStyle(element).display,
        rect: element.getBoundingClientRect().toJSON(),
      })),
      drawCardLayers: Array.from(document.querySelectorAll('[data-tutorial-layer="draw-cards"]')).map((element) => {
        const card = element.querySelector("[data-card-swipe-card]");
        return {
          visible: Boolean(element.getClientRects().length),
          ariaHidden: element.getAttribute("aria-hidden"),
          phase: element.getAttribute("data-card-swipe-phase"),
          entryComplete: element.getAttribute("data-card-swipe-entry-complete"),
          incomingState: element.getAttribute("data-card-swipe-incoming-state"),
          display: getComputedStyle(element).display,
          visibility: getComputedStyle(element).visibility,
          opacity: getComputedStyle(element).opacity,
          rect: element.getBoundingClientRect().toJSON(),
          card: card ? {
            className: card.className,
            pointerEvents: getComputedStyle(card).pointerEvents,
            rect: card.getBoundingClientRect().toJSON(),
            trustedSwipeTrace: window.__foxiesDeckSwipeTouchTrace ?? [],
          } : null,
        };
      }),
      authGatewayVisible: Boolean(document.querySelector("[data-mobile-auth-gateway]")),
      accountButtonCount: document.querySelectorAll('button[aria-haspopup="menu"]').length,
      syntheticEmailVisible: document.body.innerText.includes("android-returning-user@example.invalid"),
      syntheticDisplayNameVisible: document.body.innerText.includes("Foxy Android Test"),
      authCookiePresent: document.cookie.split(";").some((part) => part.trim().startsWith("sb-")),
      authCookieNames: document.cookie.split(";")
        .map((part) => part.trim().split("=", 1)[0] ?? "")
        .filter((name) => name.startsWith("sb-")),
      authStorageKeyNames: Object.keys(localStorage).filter((key) => key.startsWith("sb-")),
      profileCaches,
      entryScripts: Array.from(document.scripts)
        .map((script) => script.src)
        .filter((src) => new URL(src, location.href).pathname.startsWith("/_vite-poc/assets/index-")),
      apiRequestPaths: performance.getEntriesByType("resource")
        .map((entry) => new URL(entry.name, location.href).pathname)
        .filter((pathname) => pathname.startsWith("/api/") || pathname.includes("/auth/v1/") || pathname.includes("/rest/v1/")),
      bodyTextSample: document.body.innerText.replace(/\s+/g, " ").trim().slice(0, 500),
      resourceSamples: performance.getEntriesByType("resource")
        .map((entry) => {
          const url = new URL(entry.name, location.href);
          const resource = entry;
          const bytes = resource.encodedBodySize || resource.transferSize;
          const durationMs = resource.responseEnd - resource.responseStart;
          return {
            path: url.pathname,
            bytes,
            durationMs: Math.round(durationMs),
            throughputMbps: durationMs > 0 ? Number(((bytes * 8) / (durationMs * 1_000)).toFixed(3)) : null,
          };
        })
        .filter((entry) => entry.bytes >= 64 * 1_024 || entry.durationMs >= 1_000)
        .sort((left, right) => (left.throughputMbps ?? Infinity) - (right.throughputMbps ?? Infinity))
        .slice(0, 40),
    };
  }, requestedSurfaceTest).catch((diagnosticError) => ({
    diagnosticCaptureError: diagnosticError instanceof Error ? diagnosticError.message : String(diagnosticError),
  }));
  if (failureDiagnostics) {
    const quizTelemetry = await testPage?.evaluate(() => ({
      resources: performance.getEntriesByType("resource")
        .map((entry) => {
          const url = new URL(entry.name, location.href);
          return {
            path: url.pathname,
            durationMs: Math.round(entry.duration),
            responseStartMs: Math.round(entry.responseStart),
            responseEndMs: Math.round(entry.responseEnd),
            transferSize: entry.transferSize,
          };
        })
        .filter((entry) => entry.path.includes("/_vite-poc/assets/")
          && /quiz|worker|catalog|card-definitions|\/cards-[^/]+\.js(?:$|\?)/i.test(entry.path)),
      workers: window.__foxiesDeckAndroidQuizWorkers ?? [],
    })).catch(() => null);
    Object.assign(failureDiagnostics, {
      pageErrors,
      browserConsoleErrors,
      failedRequests,
      apiResponses,
      mockedProfileRequestObserved: profileRequestMocked,
      apiPaths: [...new Set(apiPaths)].sort(),
      partialLearnFlow: learnFlowDiagnostics,
      quizTelemetry,
      pricingInteractionDiagnostics,
      landingReadinessMilestones: await testPage?.evaluate(
        () => window.__foxiesDeckVitePocMilestones ?? [],
      ).catch(() => landingReadinessMilestones),
    });
  }
  await testPage?.screenshot({ path: screenshotPath, fullPage: false }).catch(() => undefined);
  report = {
    mode: launchIsolatedBrowser
      ? "isolated-playwright-browser-local-vite-with-synthetic-auth-and-mocked-backend"
      : appOrigin === "https://www.foxiesdeck.com"
      ? "android-webview-local-vite-with-synthetic-auth-and-mocked-backend"
      : "local-vite-browser-with-synthetic-auth-and-mocked-backend",
    focusedSurface: requestedSurfaceTest,
    pass: false,
    error: error instanceof Error ? error.message : String(error),
    testPageState,
    landingReadyTimeoutMs,
    landingReadinessGateTransitions: await testPage?.evaluate(
      () => window.__foxiesDeckLandingReadinessGateTransitions ?? [],
    ).catch(() => null),
    landingReadyMs,
    landingReadyDocumentMs,
    landingWaitStrategy,
    slowConnectionPrompt: slowConnectionPromptDiagnostics,
    landingNavigationTiming,
    landingReadinessMilestones,
    failureDiagnostics,
    pageErrors,
    browserConsoleErrors,
    failedRequests,
    apiPaths: [...new Set(apiPaths)].sort(),
    apiResponses,
  };
} finally {
  if (browser) {
    try {
      await landingProfilerSession?.detach().catch(() => undefined);
      await focusedNetworkProbeSession?.detach().catch(() => undefined);
      const page = browser.contexts()[0]?.pages().find((item) => isViteAppUrl(item.url()));
      const context = testContext ?? browser.contexts()[0];
      let cleanupPage = testPage && !testPage.isClosed() ? testPage : page ?? context?.pages().find((item) => {
        try { return new URL(item.url()).origin === appOrigin; } catch { return false; }
      });
      if ((!cleanupPage || cleanupPage.isClosed()) && context) {
        cleanupPage = await context.newPage().catch(() => null);
        if (cleanupPage) {
          await cleanupPage.route("**/*", (route) => {
            const url = new URL(route.request().url());
            if (url.hostname === supabaseHost || isAppApiPath(url)
              || (url.origin === appOrigin && ["POST", "PUT", "PATCH", "DELETE"].includes(route.request().method().toUpperCase()))) {
              return route.abort("blockedbyclient");
            }
            return route.continue();
          }).catch(() => undefined);
          await cleanupPage.goto(appUrl, { waitUntil: "domcontentloaded", timeout: 25_000 }).catch(() => undefined);
        }
      }
      if (cleanupPage && context) {
        if (originalViewport) {
          await cleanupPage.setViewportSize(originalViewport).catch(() => undefined);
        }
        const cleanupResult = await cleanupPage.evaluate(async ({ priorStorage, priorSessionStorage, profileId }) => {
          const priorKeys = new Set(Object.keys(priorStorage));
          for (let index = localStorage.length - 1; index >= 0; index -= 1) {
            const key = localStorage.key(index);
            if (key && !priorKeys.has(key)) localStorage.removeItem(key);
          }
          for (const [key, value] of Object.entries(priorStorage)) {
            if (value === null) localStorage.removeItem(key);
            else localStorage.setItem(key, value);
          }
          const sortedEntries = (value) => Object.entries(value).sort(([left], [right]) => left.localeCompare(right));
          let syntheticRowsRemoved = true;
          const databaseNames = await indexedDB.databases().catch(() => []);
          if (databaseNames.some((database) => database.name === "foxiesdeck-offline-v1")) {
            const database = await new Promise((resolve, reject) => {
              const request = indexedDB.open("foxiesdeck-offline-v1");
              request.onsuccess = () => resolve(request.result);
              request.onerror = () => reject(request.error);
            });
            try {
              const stores = ["profiles", "cards", "notes", "drafts"].filter((name) => database.objectStoreNames.contains(name));
              if (stores.length) {
                const transaction = database.transaction(stores, "readwrite");
                if (database.objectStoreNames.contains("profiles")) {
                  transaction.objectStore("profiles").delete(profileId);
                }
                for (const name of ["cards", "notes", "drafts"]) {
                  if (!database.objectStoreNames.contains(name)) continue;
                  const store = transaction.objectStore(name);
                  const index = store.indexNames.contains("profileId") ? store.index("profileId") : null;
                  if (!index) continue;
                  const request = index.openKeyCursor(IDBKeyRange.only(profileId));
                  request.onsuccess = () => {
                    const cursor = request.result;
                    if (!cursor) return;
                    store.delete(cursor.primaryKey);
                    cursor.continue();
                  };
                }
                await new Promise((resolve, reject) => {
                  transaction.oncomplete = () => resolve(undefined);
                  transaction.onerror = () => reject(transaction.error);
                  transaction.onabort = () => reject(transaction.error);
                });
                const verification = database.transaction(stores, "readonly");
                const checks = [];
                if (database.objectStoreNames.contains("profiles")) {
                  checks.push(new Promise((resolve) => {
                    const request = verification.objectStore("profiles").get(profileId);
                    request.onsuccess = () => resolve(request.result === undefined);
                    request.onerror = () => resolve(false);
                  }));
                }
                for (const name of ["cards", "notes", "drafts"]) {
                  if (!database.objectStoreNames.contains(name)) continue;
                  const store = verification.objectStore(name);
                  if (!store.indexNames.contains("profileId")) {
                    checks.push(Promise.resolve(false));
                    continue;
                  }
                  checks.push(new Promise((resolve) => {
                    const request = store.index("profileId").count(profileId);
                    request.onsuccess = () => resolve(request.result === 0);
                    request.onerror = () => resolve(false);
                  }));
                }
                syntheticRowsRemoved = (await Promise.all(checks)).every(Boolean);
              }
            } finally {
              database.close();
            }
          }
          for (let index = localStorage.length - 1; index >= 0; index -= 1) {
            const key = localStorage.key(index);
            if (key && !priorKeys.has(key)) localStorage.removeItem(key);
          }
          for (const [key, value] of Object.entries(priorStorage)) {
            if (value === null) localStorage.removeItem(key);
            else localStorage.setItem(key, value);
          }
          const priorSessionKeys = new Set(Object.keys(priorSessionStorage));
          for (let index = sessionStorage.length - 1; index >= 0; index -= 1) {
            const key = sessionStorage.key(index);
            if (key && !priorSessionKeys.has(key)) sessionStorage.removeItem(key);
          }
          for (const [key, value] of Object.entries(priorSessionStorage)) {
            if (value === null) sessionStorage.removeItem(key);
            else sessionStorage.setItem(key, value);
          }
          const finalStorage = Object.fromEntries(
            Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))
              .filter((key) => key !== null)
              .map((key) => [key, localStorage.getItem(key)]),
          );
          const storageRestored = JSON.stringify(sortedEntries(finalStorage))
            === JSON.stringify(sortedEntries(priorStorage));
          const finalSessionStorage = Object.fromEntries(
            Array.from({ length: sessionStorage.length }, (_, index) => sessionStorage.key(index))
              .filter((key) => key !== null)
              .map((key) => [key, sessionStorage.getItem(key)]),
          );
          const sessionStorageRestored = JSON.stringify(sortedEntries(finalSessionStorage))
            === JSON.stringify(sortedEntries(priorSessionStorage));
          return { storageRestored, sessionStorageRestored, syntheticRowsRemoved };
        }, { priorStorage: storageSnapshot ?? {}, priorSessionStorage: sessionStorageSnapshot ?? {}, profileId: userId }).catch(() => null);

        const cookiesRestoredBeforeReload = await restoreAppCookies(context).catch(() => false);
        await cleanupPage.goto(appUrl, { waitUntil: "domcontentloaded", timeout: 25_000 }).catch(() => undefined);
        await cleanupPage.waitForFunction(() => Boolean(document.querySelector("#root")?.childElementCount), undefined, {
          timeout: 15_000,
        }).catch(() => undefined);
        await cleanupPage.waitForFunction(() => window.__foxiesDeckNativeLandingReady === true, undefined, {
          timeout: 20_000,
        }).catch(() => undefined);
        const finalStorageState = await cleanupPage.evaluate(({ priorStorage, priorSessionStorage }) => {
          const priorKeys = new Set(Object.keys(priorStorage));
          for (let index = localStorage.length - 1; index >= 0; index -= 1) {
            const key = localStorage.key(index);
            if (key && !priorKeys.has(key)) localStorage.removeItem(key);
          }
          for (const [key, value] of Object.entries(priorStorage)) {
            if (value === null) localStorage.removeItem(key);
            else localStorage.setItem(key, value);
          }
          const priorSessionKeys = new Set(Object.keys(priorSessionStorage));
          for (let index = sessionStorage.length - 1; index >= 0; index -= 1) {
            const key = sessionStorage.key(index);
            if (key && !priorSessionKeys.has(key)) sessionStorage.removeItem(key);
          }
          for (const [key, value] of Object.entries(priorSessionStorage)) {
            if (value === null) sessionStorage.removeItem(key);
            else sessionStorage.setItem(key, value);
          }
          const sortedEntries = (value) => Object.entries(value).sort(([left], [right]) => left.localeCompare(right));
          const currentStorage = Object.fromEntries(
            Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))
              .filter((key) => key !== null)
              .map((key) => [key, localStorage.getItem(key)]),
          );
          const currentSessionStorage = Object.fromEntries(
            Array.from({ length: sessionStorage.length }, (_, index) => sessionStorage.key(index))
              .filter((key) => key !== null)
              .map((key) => [key, sessionStorage.getItem(key)]),
          );
          const expectedKeys = Object.keys(priorStorage).sort();
          const actualKeys = Object.keys(currentStorage).sort();
          const sharedKeys = expectedKeys.filter((key) => Object.hasOwn(currentStorage, key));
          return {
            localStorageRestored: JSON.stringify(sortedEntries(currentStorage)) === JSON.stringify(sortedEntries(priorStorage)),
            sessionStorageRestored: JSON.stringify(sortedEntries(currentSessionStorage))
              === JSON.stringify(sortedEntries(priorSessionStorage)),
            localStorageDiff: {
              extraKeys: actualKeys.filter((key) => !expectedKeys.includes(key)),
              missingKeys: expectedKeys.filter((key) => !actualKeys.includes(key)),
              changedKeys: sharedKeys.filter((key) => currentStorage[key] !== priorStorage[key]),
            },
          };
        }, { priorStorage: storageSnapshot ?? {}, priorSessionStorage: sessionStorageSnapshot ?? {} }).catch(() => ({
          localStorageRestored: false,
          sessionStorageRestored: false,
        }));
        const finalStorageRestored = finalStorageState.localStorageRestored;
        await cleanupPage.unrouteAll({ behavior: "wait" }).catch(() => undefined);
        const cookieRestored = await restoreAppCookies(context).catch(() => false);
        report = {
          ...report,
          cleanup: {
            ...(cleanupResult ?? { storageRestored: false, syntheticRowsRemoved: false }),
            storageRestoredAfterReload: finalStorageRestored,
            storageDiffAfterReload: finalStorageState.localStorageDiff ?? null,
            sessionStorageRestoredAfterReload: finalStorageState.sessionStorageRestored,
            cookiesRestoredBeforeReload,
            cookieRestored,
          },
          pass: Boolean(report?.pass && cleanupResult?.storageRestored && cleanupResult?.sessionStorageRestored
            && cleanupResult?.syntheticRowsRemoved && finalStorageRestored
            && finalStorageState.sessionStorageRestored && cookiesRestoredBeforeReload && cookieRestored),
        };
      }
    } finally {
      await browser.close().catch(() => undefined);
    }
  }

  const configuredDeviceSerial = process.env.FOXIESDECK_ANDROID_DEVICE_SERIAL ?? "emulator-5554";
  report = {
    ...report,
    androidDeviceLabel: process.env.FOXIESDECK_ANDROID_DEVICE_LABEL
      ?? (configuredDeviceSerial.startsWith("emulator-") ? "Android emulator" : "Physical Android device"),
  };
  await fs.mkdir(path.dirname(reportPath), { recursive: true });
  await fs.writeFile(reportPath, `${JSON.stringify(report ?? { pass: false }, null, 2)}\n`, "utf8");
  console.log(JSON.stringify(report ?? { pass: false }, null, 2));
}

if (!report?.pass) process.exitCode = 1;
