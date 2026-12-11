#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { loadEnv, preview } from "vite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const baseUrl = "http://127.0.0.1:4175";
const routerBase = "/_vite-poc";
const skipLearnFlow = process.env.FOXIESDECK_RETURNING_USER_SKIP_LEARN === "1";
const outputPath = path.join(
  root,
  ".android-migration-artifacts",
  skipLearnFlow ? "vite-returning-user-inventory-smoke.json" : "vite-returning-user-smoke.json",
);
const syntheticUserId = "00000000-0000-4000-a000-000000000001";
const syntheticEmail = "returning-user@example.invalid";
const nowSeconds = Math.floor(Date.now() / 1000);

const profile = {
  displayName: "Foxy Return Test",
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
  blueGems: 0,
  greenGems: 0,
  purpleGems: 0,
  pushMarketingEnabled: false,
  leaderboardVisible: false,
  theme: "default",
  profilePictureIndex: 0,
};

const authUser = {
  id: syntheticUserId,
  aud: "authenticated",
  role: "authenticated",
  email: syntheticEmail,
  email_confirmed_at: new Date().toISOString(),
  phone: "",
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: {},
  identities: [{ provider: "email", identity_id: syntheticUserId }],
  created_at: new Date(Date.now() - 86_400_000).toISOString(),
  updated_at: new Date().toISOString(),
};

const jwtPart = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const accessToken = `${jwtPart({ alg: "HS256", typ: "JWT" })}.${jwtPart({
  iss: "https://synthetic.supabase.invalid/auth/v1",
  sub: syntheticUserId,
  aud: "authenticated",
  role: "authenticated",
  email: syntheticEmail,
  iat: nowSeconds,
  exp: nowSeconds + 3_600,
})}.synthetic-signature`;
const session = {
  access_token: accessToken,
  token_type: "bearer",
  expires_in: 3_600,
  expires_at: nowSeconds + 3_600,
  refresh_token: "synthetic-refresh-token",
  user: authUser,
};

const environmentDirectory = path.resolve(process.env.FOXIESDECK_ENV_DIR ?? root);
const publicEnvironment = loadEnv("production", environmentDirectory, "NEXT_PUBLIC_");
const configuredSupabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  ?? publicEnvironment.NEXT_PUBLIC_SUPABASE_URL;
if (!configuredSupabaseUrl) throw new Error("The Vite build test requires the configured public Supabase URL.");
const supabaseHost = new URL(configuredSupabaseUrl).host.toLowerCase();

const projectRef = supabaseHost.split(".")[0];
const cookieName = `sb-${projectRef}-auth-token`;
const cookieValue = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
const cachedProfile = {
  version: 1,
  userId: syntheticUserId,
  savedAt: Date.now(),
  profile,
};

const server = await preview({
  configFile: path.join(root, "vite.poc.config.ts"),
  preview: { host: "127.0.0.1", port: 4175, strictPort: true },
});

let browser;
try {
  browser = await chromium.launch({
    headless: true,
    args: ["--host-resolver-rules=MAP * ~NOTFOUND,EXCLUDE localhost,EXCLUDE 127.0.0.1"],
  });
  const context = await browser.newContext({
    viewport: { width: 412, height: 915 },
    serviceWorkers: "block",
  });
  await context.addCookies([{
    name: cookieName,
    value: cookieValue,
    url: baseUrl,
    httpOnly: false,
    secure: false,
    sameSite: "Lax",
  }]);
  await context.addInitScript(({ profileCache, userId, apiOrigin, supabaseHost, authUser, profile }) => {
    localStorage.setItem(`foxiesdeck:auth-profile:v1:${encodeURIComponent(userId)}`, JSON.stringify(profileCache));
    localStorage.setItem("foxiesdeck-cookie-notice-dismissed", "true");
    const milestones = window.__foxiesDeckVitePocMilestones = [];
    const pushMilestones = Array.prototype.push;
    milestones.push = (...entries) => {
      if (entries.some((entry) => entry?.name === "screen_interactive")) {
        window.__foxiesDeckScreenInteractiveAtMs ??= performance.now();
      }
      return pushMilestones.apply(milestones, entries);
    };
    const mockStateKey = "foxiesdeck:test:returning-user-mocks";
    let priorMocks = {};
    try {
      priorMocks = JSON.parse(sessionStorage.getItem(mockStateKey) ?? "{}") ?? {};
    } catch {
      priorMocks = {};
    }
    const mocks = window.__foxiesDeckReturningUserMocks = {
      apiPaths: [],
      supabasePaths: [],
      externalRequestOrigins: [],
      mockedProfileRequest: false,
      syntheticInventory: [],
      inventoryAddMutation: null,
      ...priorMocks,
    };
    const persistMocks = () => sessionStorage.setItem(mockStateKey, JSON.stringify(mocks));
    const originalFetch = window.fetch.bind(window);
    const jsonResponse = (body, status = 200) => new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });

    window.fetch = async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      if (url.hostname === supabaseHost) {
        mocks.supabasePaths.push(url.pathname);
        persistMocks();
        if (url.pathname === "/rest/v1/user_profiles") {
          mocks.mockedProfileRequest = true;
          persistMocks();
          return jsonResponse({
            display_name: profile.displayName,
            preferred_language_code: profile.preferredLanguageCode,
            preferred_ui_locale: profile.preferredUiLocale,
            preferred_tier: profile.preferredTier,
            onboarding_completed: profile.onboardingCompleted,
            ai_practice_points: 0,
            chest_points: 0,
            streak_points: 0,
            mission_points: 0,
            quiz_result_points: 0,
            quiz_result_medals: 0,
            game_points: 0,
            gem_points: 0,
            blue_gems: 0,
            green_gems: 0,
            purple_gems: 0,
            push_marketing_enabled: false,
            leaderboard_visible: false,
            theme: "default",
            profile_picture_index: 0,
          });
        }
        if (url.pathname === "/auth/v1/user") return jsonResponse(authUser);
        return jsonResponse({ message: "isolated_test_mock" }, 404);
      }

      if (url.origin === apiOrigin && url.pathname.startsWith("/api/")) {
        mocks.apiPaths.push(url.pathname);
        persistMocks();
        let body = { status: "error", message: "isolated_test_mock" };
        if (url.pathname.endsWith("/inventory")) {
          body = { status: "success", message: "", data: { cards: mocks.syntheticInventory, attempts: [] } };
        } else if (url.pathname.endsWith("/mutate") && request.method === "POST") {
          const payload = await request.clone().json().catch(() => null);
          if (payload?.operation === "add_card" && typeof payload.sourceKey === "string") {
            mocks.inventoryAddMutation = { operation: payload.operation, sourceKey: payload.sourceKey };
            mocks.syntheticInventory = [{
              cardId: payload.sourceKey,
              status: "active",
              correctCount: 0,
              addedAt: new Date().toISOString(),
            }];
            persistMocks();
          }
          body = { status: "success", message: "", data: { cards: mocks.syntheticInventory, attempts: [] } };
        } else if (url.pathname.endsWith("/custom-cards")) {
          body = { status: "success", message: "", data: [] };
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
              leaderboardVisible: false,
            },
            entries: [],
            canViewLeaderboard: false,
          };
        }
        return jsonResponse(body, body.status === "error" ? 503 : 200);
      }

      if (url.origin !== location.origin) {
        if (!mocks.externalRequestOrigins.includes(url.origin)) mocks.externalRequestOrigins.push(url.origin);
        persistMocks();
        throw new TypeError("External network requests are disabled in this isolated test.");
      }
      return originalFetch(input, init);
    };
  }, {
    profileCache: cachedProfile,
    userId: syntheticUserId,
    apiOrigin: baseUrl,
    supabaseHost,
    authUser,
    profile,
  });

  const page = await context.newPage();
  const pageErrors = [];
  const externalRequestOrigins = new Set();
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.origin !== baseUrl) externalRequestOrigins.add(url.origin);
  });

  const navigation = await page.goto(`${baseUrl}${routerBase}/`, { waitUntil: "domcontentloaded", timeout: 20_000 });
  const landingVisible = await page.locator("[data-mobile-landing-dashboard]")
    .waitFor({ state: "visible", timeout: 20_000 })
    .then(() => true)
    .catch(() => false);
  if (landingVisible) {
    await page.waitForFunction(
      () => window.__foxiesDeckVitePocMilestones?.some((entry) => entry.name === "screen_interactive"),
      undefined,
      { timeout: 20_000 },
    );
  }
  const authenticatedStartupBudget = landingVisible
    ? await page.evaluate(() => {
      const navigation = performance.getEntriesByType("navigation")[0];
      const screenInteractiveAtMs = window.__foxiesDeckScreenInteractiveAtMs ?? performance.now();
      const allAssets = performance.getEntriesByType("resource").filter((entry) => {
        const url = new URL(entry.name, location.href);
        return url.origin === location.origin
          && /\.(?:js|css|woff2?|ttf|otf|png|jpe?g|webp|avif|svg)$/i.test(url.pathname);
      });
      const assets = allAssets.filter((entry) => entry.startTime <= screenInteractiveAtMs);
      const bytes = (entry) => Number.isFinite(entry.transferSize)
        ? entry.transferSize
        : entry.encodedBodySize || 0;
      const bytesFor = (pattern) => assets
        .filter((entry) => pattern.test(new URL(entry.name, location.href).pathname))
        .reduce((total, entry) => total + bytes(entry), 0);
      const visibleImageUrls = new Set(Array.from(document.images)
        .filter((image) => {
          const bounds = image.getBoundingClientRect();
          if (!image.complete || image.naturalWidth === 0 || bounds.width <= 0 || bounds.height <= 0) return false;
          const left = Math.max(0, bounds.left);
          const right = Math.min(innerWidth, bounds.right);
          const top = Math.max(0, bounds.top);
          const bottom = Math.min(innerHeight, bounds.bottom);
          if (right <= left || bottom <= top) return false;
          return [
            [(left + right) / 2, (top + bottom) / 2],
            [left + (right - left) * 0.2, top + (bottom - top) * 0.2],
            [left + (right - left) * 0.8, top + (bottom - top) * 0.8],
          ].some(([x, y]) => document.elementFromPoint(x, y) === image);
        })
        .map((image) => new URL(image.currentSrc || image.src, location.href).href));
      const visibleMediaBytes = assets
        .filter((entry) => visibleImageUrls.has(entry.name))
        .reduce((total, entry) => total + bytes(entry), 0);
      const navigationBytes = navigation ? bytes(navigation) : 0;
      const criticalJsCssFontBytes = bytesFor(/\.js$/i)
        + bytesFor(/\.css$/i)
        + bytesFor(/\.(?:woff2?|ttf|otf)$/i);
      const totalCriticalBytes = navigationBytes + assets.reduce((total, entry) => total + bytes(entry), 0);
      const limits = {
        criticalJsCssFontBytes: 3.5 * 1024 * 1024,
        visibleMediaBytes: 1 * 1024 * 1024,
        totalCriticalBytes: 4.5 * 1024 * 1024,
      };
      return {
        limits,
        screenInteractiveAtMs,
        criticalJsCssFontBytes,
        visibleMediaBytes,
        totalCriticalBytes,
        navigationBytes,
        assetCount: assets.length,
        allAssetCount: allAssets.length,
        postInteractiveAssetCount: allAssets.length - assets.length,
        visibleImageCount: visibleImageUrls.size,
        criticalAssetPaths: assets
          .map((entry) => ({
            path: new URL(entry.name, location.href).pathname,
            transferBytes: bytes(entry),
          }))
          .filter((entry) => entry.transferBytes > 0)
          .sort((left, right) => right.transferBytes - left.transferBytes)
          .slice(0, 12),
        passes: criticalJsCssFontBytes <= limits.criticalJsCssFontBytes
          && visibleMediaBytes <= limits.visibleMediaBytes
          && totalCriticalBytes <= limits.totalCriticalBytes,
      };
    })
    : null;
  const accountMenuButton = page.locator('button[aria-haspopup="menu"]');
  const accountButtonCount = landingVisible ? await accountMenuButton.count() : 0;
  if (accountButtonCount > 0) {
    await accountMenuButton.first().click({ timeout: 5_000 });
    await page.getByText(syntheticEmail, { exact: true }).waitFor({ state: "visible", timeout: 5_000 }).catch(() => undefined);
  }
  const authenticatedAccountMenuVisible = await page.getByText(syntheticEmail, { exact: true }).isVisible().catch(() => false);

  let inventoryAdd = {
    cardTerm: null,
    mutationPath: null,
    mutationSourceKey: null,
    mutationObserved: false,
    localInventoryPersisted: false,
    routeAfterNavigation: null,
    cardTextMatches: [],
    cardVisibleAfterNavigation: false,
  };
  const learnFlow = {
    route: null,
    startLearningEnabled: false,
    languageSelectionVisible: false,
    presentationSelectionVisible: false,
    countSelectionVisible: false,
    quizQuestionVisible: false,
    questionType: null,
    questionReadyMs: null,
    quizPoolWorkerLoaded: false,
    quizPoolAssets: [],
  };
  if (authenticatedAccountMenuVisible) {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`${baseUrl}${routerBase}/card-draw?language=de&tier=A1`, {
      waitUntil: "domcontentloaded",
      timeout: 20_000,
    });
    await page.locator("[data-card-draw-workbench]").waitFor({ state: "visible", timeout: 20_000 });
    const drawButton = page.locator("[data-card-draw-draw-actions] button").first();
    await page.waitForFunction(() => {
      const button = document.querySelector("[data-card-draw-draw-actions] button");
      return Boolean(button && !button.disabled);
    }, undefined, { timeout: 20_000 }).catch(async (error) => {
      const drawDiagnostics = await page.evaluate(() => ({
        button: document.querySelector("[data-card-draw-draw-actions] button")?.outerHTML ?? null,
        bodyText: document.body.innerText.replace(/\s+/g, " ").trim().slice(0, 500),
        pathname: `${location.pathname}${location.search}`,
      }));
      await page.screenshot({ path: path.join(path.dirname(outputPath), "vite-returning-user-card-draw-failure.png") });
       const mockDiagnostics = await page.evaluate(() => window.__foxiesDeckReturningUserMocks);
       console.error(JSON.stringify({ drawDiagnostics, mockDiagnostics }, null, 2));
      throw error;
    });
    await drawButton.click();
    const firstCardBack = page.locator('[data-card-deal-index="0"] article[data-card-face="back"]');
    await firstCardBack.waitFor({ state: "visible", timeout: 20_000 });
    inventoryAdd.cardTerm = await firstCardBack.getAttribute("aria-label");
    await firstCardBack.click();
    await page.locator('[data-card-deal-index="0"] [data-tutorial-target="card-add"]').click();
    await page.waitForFunction(() => Boolean(window.__foxiesDeckReturningUserMocks?.inventoryAddMutation), undefined, {
      timeout: 15_000,
    });
    const addMutation = await page.evaluate(() => window.__foxiesDeckReturningUserMocks.inventoryAddMutation);
    inventoryAdd.mutationPath = "/api/mobile/v1/mutate";
    inventoryAdd.mutationSourceKey = addMutation?.sourceKey ?? null;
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
    await page.waitForFunction(() => Boolean(document.querySelector('[data-card-draw-exit-kind="add"]')), undefined, {
      timeout: 10_000,
    });
    await page.locator('a[href$="/my-cards"]:visible').first().click();
    await page.locator("[data-my-cards-page]").waitFor({ state: "visible", timeout: 20_000 }).catch(async (error) => {
      const routeDiagnostics = await page.evaluate(() => {
        let persistedCardCount = null;
        try {
          const persisted = JSON.parse(localStorage.getItem("foxiesdeck:v3") ?? "null");
          persistedCardCount = Array.isArray(persisted?.state?.cards) ? persisted.state.cards.length : null;
        } catch {
          persistedCardCount = -1;
        }
        return {
          href: location.href,
          bodyText: document.body.innerText.replace(/\s+/g, " ").trim().slice(0, 600),
          persistedCardCount,
        };
      });
       const mockDiagnostics = await page.evaluate(() => window.__foxiesDeckReturningUserMocks);
       console.error(JSON.stringify({ routeDiagnostics, mockDiagnostics }, null, 2));
      await page.screenshot({ path: path.join(path.dirname(outputPath), "vite-returning-user-inventory-failure.png") });
      throw error;
    });
    inventoryAdd.routeAfterNavigation = await page.evaluate(() => `${location.pathname}${location.search}`);
    const visibleCardTerm = inventoryAdd.cardTerm?.replace(/:\s*Click to flip$/, "") ?? "";
    if (visibleCardTerm) {
      inventoryAdd.cardTextMatches = await page.getByText(visibleCardTerm, { exact: true }).evaluateAll((elements) =>
        elements.slice(0, 12).map((element) => {
          const style = getComputedStyle(element);
          const bounds = element.getBoundingClientRect();
          return {
            tagName: element.tagName,
            visible: element.getClientRects().length > 0
              && style.visibility !== "hidden"
              && style.display !== "none"
              && bounds.width > 0
              && bounds.height > 0,
            text: element.textContent?.trim().slice(0, 100) ?? "",
          };
        }),
      ).catch(() => []);
    }
    inventoryAdd.cardVisibleAfterNavigation = inventoryAdd.cardTextMatches.some((match) => match.visible);
    inventoryAdd.mutationObserved = addMutation?.operation === "add_card"
      && inventoryAdd.mutationPath === "/api/mobile/v1/mutate"
      && addMutation.sourceKey === inventoryAdd.mutationSourceKey;

    if (!skipLearnFlow) {
      await page.setViewportSize({ width: 412, height: 915 });
      await page.locator('[data-mobile-main-nav] a:visible').nth(2).click({ timeout: 10_000 });
      await page.locator("[data-mobile-landing-dashboard]")
        .waitFor({ state: "visible", timeout: 20_000 })
        .catch(() => undefined);
      await page.waitForFunction(() => {
        const button = document.querySelector('[data-tutorial-target="start-learning"]');
        return Boolean(button && !button.hasAttribute("disabled"));
      }, undefined, { timeout: 20_000 }).catch(() => undefined);
      const startLearning = page.locator('[data-tutorial-target="start-learning"]');
      learnFlow.startLearningEnabled = await startLearning.count() > 0
        && await startLearning.isEnabled().catch(() => false);
      if (learnFlow.startLearningEnabled) await startLearning.click();
      learnFlow.route = await page.evaluate(() => `${location.pathname}${location.search}`);
      learnFlow.languageSelectionVisible = await page.locator("[data-quiz-language-selection]")
        .waitFor({ state: "visible", timeout: 20_000 })
        .then(() => true)
        .catch(() => false);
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
        const questionStartTime = Date.now();
        await page.locator("[data-quiz-count-selection] button:not([disabled])").first().click();
        learnFlow.quizQuestionVisible = await page.locator("[data-quiz-question-content]:visible")
          .first()
          .waitFor({ state: "visible", timeout: 60_000 })
          .then(() => true)
          .catch(() => false);
        if (learnFlow.quizQuestionVisible) {
          learnFlow.questionReadyMs = Date.now() - questionStartTime;
          learnFlow.questionType = await page.locator("[data-quiz-question-content]:visible")
            .first()
            .getAttribute("data-quiz-question-content");
        }
      }
      const quizAssets = await page.evaluate(() => performance.getEntriesByType("resource")
        .filter((entry) => new URL(entry.name, location.href).pathname.includes("quiz-pool"))
        .map((entry) => ({ path: new URL(entry.name, location.href).pathname, transferSize: entry.transferSize })));
      learnFlow.quizPoolWorkerLoaded = quizAssets.length > 0;
      learnFlow.quizPoolAssets = quizAssets;
      learnFlow.route = await page.evaluate(() => `${location.pathname}${location.search}`);
    }
  }

  const { diagnostics, mockState } = await page.evaluate(() => ({
    diagnostics: {
      authCookieNames: document.cookie.split(";").map((part) => part.trim().split("=", 1)[0]).filter((name) => name.startsWith("sb-")),
      authProfileCacheKeys: Object.keys(localStorage).filter((key) => key.startsWith("foxiesdeck:auth-profile:")),
      gatewayVisible: Boolean(document.querySelector("[data-mobile-auth-gateway]")),
      bodyContainsSyntheticEmail: document.body.innerText.includes("returning-user@example.invalid"),
      bodyText: document.body.innerText.replace(/\s+/g, " ").trim().slice(0, 220),
      pathname: `${location.pathname}${location.search}`,
    },
    mockState: window.__foxiesDeckReturningUserMocks,
  }));
  const mockedProfileRequest = mockState.mockedProfileRequest;
  const supabasePaths = [...new Set(mockState.supabasePaths)].sort();
  const apiPaths = [...new Set(mockState.apiPaths)].sort();
  const allExternalRequestOrigins = new Set([
    ...externalRequestOrigins,
    ...mockState.externalRequestOrigins,
  ]);

  const report = {
    mode: "browser-local-vite-preview-with-synthetic-session-and-mocked-backend",
    assertionScope: skipLearnFlow ? "authenticated-startup-and-inventory-only" : "authenticated-startup-inventory-and-learn-smoke",
    route: "/",
    navigationStatus: navigation?.status() ?? null,
    landingVisible,
    authenticatedStartupBudget,
    authenticatedAccountMenuVisible,
    inventoryAdd,
    learnFlow,
    accountButtonCount,
    mockedProfileRequest,
    supabasePaths: [...new Set(supabasePaths)].sort(),
    apiPaths: [...new Set(apiPaths)].sort(),
    externalRequestOrigins: [...allExternalRequestOrigins].sort(),
    diagnostics,
    pageErrors,
    pass: landingVisible
      && authenticatedStartupBudget?.passes === true
      && authenticatedAccountMenuVisible
      && accountButtonCount > 0
      && inventoryAdd.mutationObserved
      && inventoryAdd.localInventoryPersisted
      && inventoryAdd.routeAfterNavigation === `${routerBase}/my-cards`
      && inventoryAdd.cardVisibleAfterNavigation
      && (skipLearnFlow || (
        learnFlow.startLearningEnabled
        && learnFlow.route?.startsWith(`${routerBase}/learn`)
        && learnFlow.presentationSelectionVisible
        && learnFlow.countSelectionVisible
        && learnFlow.quizQuestionVisible
        && Boolean(learnFlow.questionType)
      ))
      && pageErrors.length === 0
      && allExternalRequestOrigins.size === 0
      && mockedProfileRequest,
  };

  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(JSON.stringify(report, null, 2));
  if (!report.pass) process.exitCode = 1;
  await context.close();
} finally {
  await browser?.close();
  await new Promise((resolve, reject) => server.httpServer.close((error) => error ? reject(error) : resolve()));
}
