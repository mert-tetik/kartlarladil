#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chromium } from "playwright";

const cdpUrl = process.env.FOXIESDECK_ANDROID_CDP_URL ?? "http://127.0.0.1:9223";
const appOrigin = new URL(process.env.FOXIESDECK_ANDROID_TEST_ORIGIN ?? "https://www.foxiesdeck.com").origin;
const packageName = process.env.FOXIESDECK_ANDROID_TEST_PACKAGE ?? "com.LigidTools.Glidecore.vitefullqa2";
const timeoutMs = 8_000;
const callbackUri = "foxiesdeck://auth/callback?error=access_denied";

assert.match(packageName, /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/u);

function isPackagedViteUrl(value) {
  try {
    const url = new URL(value);
    return url.origin === appOrigin
      && (url.pathname === "/_vite-poc" || url.pathname.startsWith("/_vite-poc/"));
  } catch {
    return false;
  }
}

async function main() {
  const browser = await chromium.connectOverCDP(cdpUrl);
  try {
    const page = browser.contexts().flatMap((context) => context.pages())
      .find((candidate) => isPackagedViteUrl(candidate.url()));
    assert.ok(page, "No already-running packaged Vite Android WebView target was found over CDP.");

    let tokenExchangeAttempts = 0;
    await page.route(/\/auth\/v1\/token(?:[?#]|$)/u, async (route) => {
      tokenExchangeAttempts += 1;
      await route.abort();
    });

    await page.evaluate(() => {
      const callback = window.FoxiesDeckNativeGoogleAuthCallback;
      if (typeof callback !== "function") {
        throw new Error("The Vite auth callback consumer is not mounted.");
      }

      window.__foxiesdeckOAuthIntentProbe = { eventReceived: false, payload: null };
      window.FoxiesDeckNativeGoogleAuthCallback = function observeCallback() {
        window.__foxiesdeckOAuthIntentProbe.payload = (
          window.__foxiesdeckNativeGoogleAuthQueue ?? []
        ).map((entry) => ({
          codePresent: Boolean(entry?.code),
          error: entry?.error ?? "",
        }));
        return callback();
      };
      window.addEventListener("foxiesdeck:native-google-auth-callback", () => {
        window.__foxiesdeckOAuthIntentProbe.eventReceived = true;
      }, { once: true });
    });

    const intent = spawnSync("adb", [
      "shell", "am", "start", "-W",
      "-n", `${packageName}/.LauncherActivity`,
      "-a", "android.intent.action.VIEW",
      "-d", callbackUri,
    ], { encoding: "utf8", timeout: 15_000 });
    if (intent.error) throw intent.error;
    assert.equal(intent.status, 0, `ADB intent failed: ${intent.stderr}`);

    await page.waitForFunction(
      () => window.__foxiesdeckOAuthIntentProbe?.eventReceived === true,
      null,
      { timeout: timeoutMs },
    );
    await page.waitForFunction(() => {
      const url = new URL(location.href);
      return url.searchParams.get("mobile-gateway-login") === "1";
    }, null, { timeout: timeoutMs });

    const result = await page.evaluate(() => {
      const url = new URL(location.href);
      return {
        origin: url.origin,
        pathname: url.pathname,
        queryKeys: [...url.searchParams.keys()],
        callback: window.__foxiesdeckOAuthIntentProbe,
      };
    });

    assert.ok(isPackagedViteUrl(`${result.origin}${result.pathname}`), "The callback left the packaged Vite route.");
    assert.equal(result.callback.eventReceived, true);
    assert.deepEqual(result.callback.payload, [{ codePresent: false, error: "access_denied" }]);
    assert.equal(tokenExchangeAttempts, 0, "An error-only callback must not attempt a Supabase PKCE token exchange.");

    console.log(JSON.stringify({
      pass: true,
      packageName,
      intentTargetedExplicitly: true,
      localViteRouteRetained: true,
      callbackEventDelivered: true,
      authorizationCodePresent: false,
      syntheticProviderErrorHandled: true,
      tokenExchangeAttempts,
      queryKeys: result.queryKeys,
      liveOAuthOrSupabaseAccountUsed: false,
    }, null, 2));
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
