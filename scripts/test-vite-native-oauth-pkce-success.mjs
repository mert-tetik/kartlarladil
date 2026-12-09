#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chromium } from "playwright";
import { loadEnv } from "vite";

const cdpUrl = process.env.FOXIESDECK_ANDROID_CDP_URL ?? "http://127.0.0.1:9223";
const appOrigin = new URL(process.env.FOXIESDECK_ANDROID_TEST_ORIGIN ?? "https://www.foxiesdeck.com").origin;
const packageName = process.env.FOXIESDECK_ANDROID_TEST_PACKAGE ?? "com.LigidTools.Glidecore.vitefullqa2";
const envDirectory = process.env.FOXIESDECK_ENV_DIR ?? process.cwd();
const publicEnv = loadEnv("production", envDirectory, "NEXT_PUBLIC_");
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? publicEnv.NEXT_PUBLIC_SUPABASE_URL;
assert.ok(supabaseUrl, "The isolated Android OAuth test requires the configured Supabase project URL.");

const supabaseOrigin = new URL(supabaseUrl).origin;
const projectRef = new URL(supabaseUrl).hostname.split(".")[0];
const verifierCookieName = `sb-${projectRef}-auth-token-code-verifier`;
const callbackCode = `synthetic-android-pkce-${crypto.randomUUID()}`;
const codeVerifier = Buffer.from(crypto.randomUUID() + crypto.randomUUID()).toString("base64url").slice(0, 43);
const syntheticUserId = "8f5c13c8-cc64-4aa3-9db7-83e01ca913c4";
const syntheticEmail = "vite-android-oauth@example.invalid";
const syntheticDisplayName = "Foxy OAuth QA";
const nowSeconds = Math.floor(Date.now() / 1000);
const timeoutMs = 20_000;

assert.match(packageName, /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/u);
assert.notEqual(supabaseOrigin, appOrigin, "The OAuth QA fixture must not use the app backend as its auth origin.");

function isPackagedViteUrl(value) {
  try {
    const url = new URL(value);
    return url.origin === appOrigin
      && (url.pathname === "/_vite-poc" || url.pathname.startsWith("/_vite-poc/"));
  } catch {
    return false;
  }
}

function base64UrlJson(value) {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

function createSyntheticJwt() {
  const header = base64UrlJson({ alg: "HS256", typ: "JWT" });
  const payload = base64UrlJson({
    sub: syntheticUserId,
    aud: "authenticated",
    role: "authenticated",
    email: syntheticEmail,
    app_metadata: { provider: "google", providers: ["google"] },
    user_metadata: { full_name: syntheticDisplayName },
    iat: nowSeconds,
    exp: nowSeconds + 3_600,
    iss: `${supabaseOrigin}/auth/v1`,
  });
  return `${header}.${payload}.synthetic-qa-signature`;
}

const accessToken = createSyntheticJwt();
const syntheticUser = {
  id: syntheticUserId,
  aud: "authenticated",
  role: "authenticated",
  email: syntheticEmail,
  email_confirmed_at: new Date(nowSeconds * 1_000).toISOString(),
  phone: "",
  app_metadata: { provider: "google", providers: ["google"] },
  user_metadata: { full_name: syntheticDisplayName },
  identities: [{ provider: "google", identity_id: syntheticUserId }],
  created_at: "2020-01-01T00:00:00.000Z",
  updated_at: new Date(nowSeconds * 1_000).toISOString(),
};
const profileRow = {
  display_name: syntheticDisplayName,
  preferred_language_code: "de",
  preferred_ui_locale: "en",
  preferred_tier: "A1",
  onboarding_completed: true,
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
};

async function main() {
  const browser = await chromium.connectOverCDP(cdpUrl);
  const context = browser.contexts()[0];
  assert.ok(context, "No Android WebView browser context is available over CDP.");

  const page = context.pages().find((candidate) => isPackagedViteUrl(candidate.url()));
  assert.ok(page, "No already-running packaged Vite Android WebView target was found over CDP.");

  const originalStorage = await page.evaluate(() => ({
    localStorage: Object.fromEntries(Object.entries(localStorage)),
    sessionStorage: Object.fromEntries(Object.entries(sessionStorage)),
  }));
  const originalCookies = await context.cookies(appOrigin);
  const cookieValue = `base64-${base64UrlJson(`${codeVerifier}/`)}`;
  const appApiRequests = [];
  const profileRequests = [];
  let tokenExchangeAttempts = 0;
  let successfulTokenExchanges = 0;
  let unexpectedSupabaseRequests = 0;
  let cleanupResult = { storageRestoredBeforeReload: false, guestSessionRestored: false };

  try {
    await page.route("**/*", async (route) => {
      const request = route.request();
      const requestUrl = new URL(request.url());

      if (requestUrl.origin === supabaseOrigin) {
        const method = request.method().toUpperCase();
        const corsHeaders = {
          "access-control-allow-origin": appOrigin,
          "access-control-allow-credentials": "true",
          "access-control-allow-methods": "GET, POST, OPTIONS",
          "access-control-allow-headers": request.headers()["access-control-request-headers"]
            ?? "apikey,authorization,content-type,x-client-info,accept-profile,content-profile,prefer",
          "access-control-max-age": "600",
          vary: "Origin",
        };

        if (method === "OPTIONS") {
          await route.fulfill({ status: 204, headers: corsHeaders });
          return;
        }

        if (requestUrl.pathname === "/auth/v1/token" && requestUrl.searchParams.get("grant_type") === "pkce") {
          tokenExchangeAttempts += 1;
          const body = request.postDataJSON();
          const validSyntheticExchange = body?.auth_code === callbackCode
            && body?.code_verifier === codeVerifier;
          if (!validSyntheticExchange) {
            await route.fulfill({
              status: 400,
              headers: { ...corsHeaders, "content-type": "application/json" },
              body: JSON.stringify({ code: "invalid_grant", message: "Synthetic PKCE fixture mismatch." }),
            });
            return;
          }

          successfulTokenExchanges += 1;
          await route.fulfill({
            status: 200,
            headers: { ...corsHeaders, "content-type": "application/json" },
            body: JSON.stringify({
              access_token: accessToken,
              token_type: "bearer",
              expires_in: 3_600,
              expires_at: nowSeconds + 3_600,
              refresh_token: "synthetic-refresh-token-never-valid",
              user: syntheticUser,
            }),
          });
          return;
        }

        if (requestUrl.pathname === "/rest/v1/user_profiles" && method === "GET") {
          const isExpectedSyntheticIdentity = requestUrl.searchParams.get("user_id") === `eq.${syntheticUserId}`
            && request.headers().authorization === `Bearer ${accessToken}`;
          profileRequests.push({ expectedSyntheticIdentity: isExpectedSyntheticIdentity });
          if (!isExpectedSyntheticIdentity) {
            await route.fulfill({
              status: 403,
              headers: { ...corsHeaders, "content-type": "application/json" },
              body: JSON.stringify({ code: "42501", message: "Unexpected test identity." }),
            });
            return;
          }

          await route.fulfill({
            status: 200,
            headers: { ...corsHeaders, "content-type": "application/json" },
            body: JSON.stringify([profileRow]),
          });
          return;
        }

        if (requestUrl.pathname === "/auth/v1/user" && method === "GET") {
          await route.fulfill({
            status: 200,
            headers: { ...corsHeaders, "content-type": "application/json" },
            body: JSON.stringify(syntheticUser),
          });
          return;
        }

        unexpectedSupabaseRequests += 1;
        await route.fulfill({
          status: 503,
          headers: { ...corsHeaders, "content-type": "application/json" },
          body: JSON.stringify({ message: "Blocked by the isolated OAuth QA fixture." }),
        });
        return;
      }

      if (requestUrl.origin === appOrigin && requestUrl.pathname.startsWith("/api/")) {
        appApiRequests.push({ method: request.method(), pathname: requestUrl.pathname });
        const isAnalytics = /\/api\/(?:mobile\/v1\/)?(?:analytics|twa-analytics)(?:\/|$)/u.test(requestUrl.pathname);
        if (isAnalytics) {
          await route.fulfill({ status: 204 });
          return;
        }

        if (requestUrl.pathname === "/api/leaderboard"
          || requestUrl.pathname === "/api/mobile/v1/leaderboard") {
          const mode = requestUrl.searchParams.get("mode") ?? "points";
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              mode,
              viewer: {
                userId: syntheticUserId,
                position: 1,
                pointsPosition: 1,
                streakPosition: 1,
                medalsPosition: 1,
                displayName: syntheticDisplayName,
                totalPoints: 0,
                streak: 0,
                medals: 0,
                leaderboardVisible: false,
              },
              entries: [],
              canViewLeaderboard: false,
            }),
          });
          return;
        }

        if (requestUrl.pathname === "/api/mobile/v1/bootstrap") {
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ schemaVersion: 2, authenticated: true, currentStreak: 0, streakDates: [] }),
          });
          return;
        }

        if (requestUrl.pathname === "/api/mobile/v1/missions") {
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ status: "success", missions: [] }),
          });
          return;
        }

        if (requestUrl.pathname === "/api/mobile/v1/subscription") {
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              status: "success",
              message: "",
              data: {
                plan: "free",
                effectivePlan: "free",
                status: "free",
                provider: "google_play",
                limits: { activeCards: 50, learnedCards: 50, aiDailyMessages: 10, aiMonthlyMessages: 200 },
                customerPortalUrl: null,
                endsAt: null,
              },
            }),
          });
          return;
        }

        if (requestUrl.pathname === "/api/mobile/v1/offline/reachability") {
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ available: true }),
          });
          return;
        }

        if (requestUrl.pathname === "/api/mobile/v1/custom-cards") {
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ status: "success", cards: [] }),
          });
          return;
        }

        if (requestUrl.pathname.endsWith("/inventory")) {
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ status: "success", message: "", data: { cards: [], attempts: [] } }),
          });
          return;
        }

        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ status: "error", message: "isolated_test_mock" }),
        });
        return;
      }

      if (requestUrl.origin === appOrigin && request.method() !== "GET" && request.method() !== "HEAD") {
        await route.fulfill({ status: 503, body: "Blocked by isolated Android OAuth QA." });
        return;
      }

      if (requestUrl.origin !== appOrigin) {
        await route.abort("blockedbyclient");
        return;
      }

      await route.continue();
    });

    await context.addCookies([{
      name: verifierCookieName,
      value: cookieValue,
      domain: new URL(appOrigin).hostname,
      httpOnly: false,
      secure: true,
      sameSite: "Lax",
      path: "/",
    }]);

    await page.evaluate(() => {
      const callback = window.FoxiesDeckNativeGoogleAuthCallback;
      if (typeof callback !== "function") {
        throw new Error("The Vite native OAuth callback consumer is not mounted.");
      }

      window.__foxiesdeckOAuthSuccessProbe = { eventReceived: false, payload: null };
      window.FoxiesDeckNativeGoogleAuthCallback = function observeCallback() {
        window.__foxiesdeckOAuthSuccessProbe.payload = (
          window.__foxiesdeckNativeGoogleAuthQueue ?? []
        ).map((entry) => ({
          codePresent: Boolean(entry?.code),
          next: entry?.next ?? "",
          errorPresent: Boolean(entry?.error),
        }));
        return callback();
      };
      window.addEventListener("foxiesdeck:native-google-auth-callback", () => {
        window.__foxiesdeckOAuthSuccessProbe.eventReceived = true;
      }, { once: true });
    });

    const callbackUri = `foxiesdeck://auth/callback?code=${encodeURIComponent(callbackCode)}&next=%2F`;
    const intentCommand = [
      "am start -W",
      `-n ${packageName}/.LauncherActivity`,
      "-a android.intent.action.VIEW",
      `-d '${callbackUri}'`,
    ].join(" ");
    const intent = spawnSync("adb", ["shell", intentCommand], { encoding: "utf8", timeout: 15_000 });
    if (intent.error) throw intent.error;
    assert.equal(intent.status, 0, "ADB did not deliver the synthetic OAuth deep link to the QA app.");

    await page.waitForFunction(
      () => window.__foxiesdeckOAuthSuccessProbe?.eventReceived === true,
      null,
      { timeout: timeoutMs },
    );
    await page.waitForFunction(
      ({ userId, profilePrefix }) => localStorage.getItem("foxiesdeck:last-auth-user-id:v1") === userId
        && localStorage.getItem(`${profilePrefix}${encodeURIComponent(userId)}`) !== null,
      { userId: syntheticUserId, profilePrefix: "foxiesdeck:auth-profile:v1:" },
      { timeout: timeoutMs },
    );

    const result = await page.evaluate(() => {
      const url = new URL(window.location.href);
      const rawLastUserId = localStorage.getItem("foxiesdeck:last-auth-user-id:v1");
      const cachedKeys = Object.keys(localStorage).filter((key) => key.startsWith("foxiesdeck:auth-profile:v1:"));
      const accountMenuButtons = [...document.querySelectorAll('button[aria-haspopup="menu"]')]
        .filter((button) => {
          const rect = button.getBoundingClientRect();
          return rect.width > 1 && rect.height > 1 && getComputedStyle(button).visibility !== "hidden";
        });
      return {
        pathname: url.pathname,
        queryKeys: [...url.searchParams.keys()],
        callback: window.__foxiesdeckOAuthSuccessProbe,
        syntheticIdentityCached: rawLastUserId === "8f5c13c8-cc64-4aa3-9db7-83e01ca913c4"
          && cachedKeys.some((key) => key.endsWith("8f5c13c8-cc64-4aa3-9db7-83e01ca913c4")),
        landingVisible: Boolean(document.querySelector("[data-mobile-landing-dashboard]")),
        localRouteErrorVisible: Boolean(document.querySelector("[data-local-vite-route-error]")),
        accountMenuTriggerVisible: accountMenuButtons.length > 0,
        testFixtureErrorVisible: (document.body?.innerText ?? "").includes("isolated_test_mock"),
      };
    });

    assert.ok(isPackagedViteUrl(`${appOrigin}${result.pathname}`), "OAuth success left the packaged Vite route.");
    assert.equal(result.callback.eventReceived, true, "The Java callback event was not observed by the Vite shell.");
    assert.deepEqual(result.callback.payload, [{ codePresent: true, next: "/", errorPresent: false }]);
    assert.equal(tokenExchangeAttempts, 1, "The synthetic PKCE authorization code must be exchanged exactly once.");
    assert.equal(successfulTokenExchanges, 1, "The PKCE exchange did not match the seeded verifier and callback code.");
    assert.ok(profileRequests.length >= 1, "Authenticated session did not request its user profile.");
    assert.ok(profileRequests.every((entry) => entry.expectedSyntheticIdentity), "A profile request used an unexpected identity.");
    assert.equal(unexpectedSupabaseRequests, 0, "An unmocked Supabase endpoint was requested.");
    assert.equal(result.syntheticIdentityCached, true, "The authenticated profile did not become the app's active session.");
    assert.equal(result.landingVisible, true, "The authenticated callback did not render the Vite landing screen.");
    assert.equal(result.localRouteErrorVisible, false, "The callback return rendered the local-route error screen.");
    assert.equal(result.accountMenuTriggerVisible, true, "The authenticated landing did not render its account-menu trigger.");
    assert.equal(result.testFixtureErrorVisible, false, "The landing showed an unhandled synthetic-fixture error.");

    console.log(JSON.stringify({
      pass: true,
      packageName,
      javaDeepLinkDelivered: true,
      viteCallbackEventReceived: true,
      syntheticPkceVerifierMatched: true,
      syntheticTokenExchangeCount: successfulTokenExchanges,
      syntheticProfileFetchCount: profileRequests.length,
      authenticatedIdentityInstalledInApp: true,
      authenticatedLandingRendered: result.landingVisible,
      accountMenuTriggerVisible: result.accountMenuTriggerVisible,
      remainedOnPackagedViteRoute: true,
      appApiRequestsIntercepted: true,
      appApiRequestPaths: [...new Set(appApiRequests.map(({ pathname }) => pathname))].sort(),
      allSupabaseRequestsIntercepted: true,
      unexpectedSupabaseRequests,
      liveOAuthProviderUsed: false,
      liveSupabaseRequestsAllowed: false,
      productionDataWritten: false,
    }, null, 2));
  } finally {
    try {
      const currentCookies = await context.cookies(appOrigin);
      const cookieKeys = new Set([
        ...originalCookies.map((cookie) => `${cookie.domain}|${cookie.name}`),
        ...currentCookies.map((cookie) => `${cookie.domain}|${cookie.name}`),
      ]);
      for (const key of cookieKeys) {
        const [domain, name] = key.split("|");
        await context.clearCookies({ domain, name });
      }
      await context.addCookies(originalCookies.map(({ expires, ...cookie }) => ({
        ...cookie,
        ...(expires > 0 ? { expires } : {}),
      })));

      // Recreate the WebView without the synthetic session before restoring
      // storage; otherwise the still-mounted authenticated provider can write
      // its test identity back while cleanup is running.
      await page.reload({ waitUntil: "domcontentloaded", timeout: timeoutMs });
      await page.locator("[data-mobile-landing-dashboard]").waitFor({ state: "attached", timeout: timeoutMs });
      await page.evaluate((snapshot) => {
        localStorage.clear();
        for (const [key, value] of Object.entries(snapshot.localStorage)) localStorage.setItem(key, value);
        sessionStorage.clear();
        for (const [key, value] of Object.entries(snapshot.sessionStorage)) sessionStorage.setItem(key, value);
      }, originalStorage);

      const restoredStorage = await page.evaluate((snapshot) =>
        JSON.stringify({
          localStorage: Object.fromEntries(Object.entries(localStorage)),
          sessionStorage: Object.fromEntries(Object.entries(sessionStorage)),
        }) === JSON.stringify(snapshot), originalStorage);
      cleanupResult.storageRestoredBeforeReload = restoredStorage;
      assert.equal(restoredStorage, true, "The QA WebView storage snapshot was not restored exactly.");
      cleanupResult.guestSessionRestored = await page.evaluate(() =>
        localStorage.getItem("foxiesdeck:last-auth-user-id:v1") === null
        && !Object.keys(localStorage).some((key) => key.startsWith("foxiesdeck:auth-profile:v1:")));
    } catch (cleanupError) {
      cleanupResult.error = cleanupError instanceof Error ? cleanupError.message : String(cleanupError);
    }

    await page.unrouteAll({ behavior: "wait" });
    await browser.close();
  }

  assert.equal(cleanupResult.storageRestoredBeforeReload, true, "Synthetic test data was not fully removed from WebView storage.");
  assert.equal(cleanupResult.guestSessionRestored, true, "The QA app did not return to its pre-test guest state.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
