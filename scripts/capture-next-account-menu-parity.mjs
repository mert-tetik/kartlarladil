#!/usr/bin/env node
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import { chromium } from "playwright";

const origin = process.env.FOXIESDECK_NEXT_QA_ORIGIN ?? "http://127.0.0.1:3111";
const supabaseOrigin = "http://127.0.0.1:3112";
const pageUrl = `${origin}/?twa=1`;
const fullScreenshotPath = process.env.FOXIESDECK_NEXT_QA_SCREENSHOT;
const menuScreenshotPath = process.env.FOXIESDECK_NEXT_QA_MENU_SCREENSHOT;
const syntheticUserId = "00000000-0000-4000-8000-000000000033";
const syntheticEmail = "migration-qa-returning-user@example.invalid";
const nowSeconds = Math.floor(Date.now() / 1_000);

if (!fullScreenshotPath || !menuScreenshotPath) {
  throw new Error("Set both isolated Next.js QA screenshot output paths.");
}
for (const outputPath of [fullScreenshotPath, menuScreenshotPath]) {
  try {
    await fs.access(outputPath);
    throw new Error(`Refusing to overwrite existing QA evidence: ${outputPath}`);
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
}

const syntheticUser = {
  id: syntheticUserId,
  aud: "authenticated",
  role: "authenticated",
  email: syntheticEmail,
  email_confirmed_at: new Date().toISOString(),
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: {},
  identities: [{ provider: "email", identity_id: syntheticUserId }],
  created_at: new Date(Date.now() - 86_400_000).toISOString(),
  updated_at: new Date().toISOString(),
};
const syntheticProfile = {
  display_name: "Migration QA User",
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
  blue_gems: 100,
  green_gems: 0,
  purple_gems: 0,
  push_marketing_enabled: false,
  leaderboard_visible: false,
  theme: "default",
  profile_picture_index: 0,
};
const { privateKey: qaPrivateKey, publicKey: qaPublicKey } = generateKeyPairSync("rsa", { modulusLength: 2_048 });
const qaJwk = {
  ...qaPublicKey.export({ format: "jwk" }),
  use: "sig",
  alg: "RS256",
  kid: "foxiesdeck-account-menu-qa",
};
const encodeJwtPart = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const jwtPayload = encodeJwtPart({
  iss: `${supabaseOrigin}/auth/v1`,
  sub: syntheticUserId,
  aud: "authenticated",
  role: "authenticated",
  email: syntheticEmail,
  iat: nowSeconds,
  exp: nowSeconds + 3_600,
});
const jwtSigningInput = `${encodeJwtPart({ alg: "RS256", typ: "JWT", kid: qaJwk.kid })}.${jwtPayload}`;
const accessToken = `${jwtSigningInput}.${sign("RSA-SHA256", Buffer.from(jwtSigningInput), qaPrivateKey).toString("base64url")}`;
const syntheticSession = {
  access_token: accessToken,
  token_type: "bearer",
  expires_in: 3_600,
  expires_at: nowSeconds + 3_600,
  refresh_token: "synthetic-qa-refresh-token",
  user: syntheticUser,
};
const authCookieName = `sb-${new URL(supabaseOrigin).hostname.split(".")[0]}-auth-token`;
const authCookieValue = `base64-${Buffer.from(JSON.stringify(syntheticSession)).toString("base64url")}`;
const mockRequests = [];
const mockSupabase = createServer((request, response) => {
  const url = new URL(request.url ?? "/", supabaseOrigin);
  const method = request.method ?? "GET";
  mockRequests.push({ method, path: url.pathname });
  response.setHeader("Access-Control-Allow-Origin", origin);
  response.setHeader("Access-Control-Allow-Headers", "authorization, apikey, content-type, x-client-info, prefer");
  response.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
  response.setHeader("Access-Control-Allow-Credentials", "true");
  response.setHeader("Cache-Control", "no-store");

  if (method === "OPTIONS") {
    response.writeHead(204).end();
    return;
  }

  let status = 200;
  let body;
  if (url.pathname === "/auth/v1/user") {
    body = syntheticUser;
  } else if (url.pathname === "/auth/v1/.well-known/jwks.json") {
    body = { keys: [qaJwk] };
  } else if (url.pathname === "/auth/v1/token" && method === "POST") {
    body = syntheticSession;
  } else if (url.pathname === "/auth/v1/logout") {
    response.writeHead(204).end();
    return;
  } else if (url.pathname === "/rest/v1/user_profiles" && method === "GET") {
    body = syntheticProfile;
  } else if (url.pathname.startsWith("/rest/v1/")) {
    body = method === "GET" ? [] : { data: null };
  } else {
    status = 404;
    body = { error: "isolated_qa_mock_only" };
  }

  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
});

await new Promise((resolve, reject) => {
  mockSupabase.once("error", reject);
  mockSupabase.listen(3112, "127.0.0.1", resolve);
});

let browser;
let context;
try {
  browser = await chromium.launch({ headless: true });
  context = await browser.newContext({
    viewport: { width: 384, height: 751 },
    deviceScaleFactor: 2.8125,
    isMobile: true,
    hasTouch: true,
    colorScheme: "dark",
  });
  await context.addCookies([{
    name: authCookieName,
    value: authCookieValue,
    url: origin,
    sameSite: "Lax",
    secure: false,
    httpOnly: false,
  }]);

  const externalRequests = [];
  const pageErrors = [];
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin && url.origin !== supabaseOrigin) {
      externalRequests.push(`${route.request().method()} ${url.origin}${url.pathname}`);
      await route.abort("blockedbyclient");
      return;
    }
    await route.continue();
  });

  const page = await context.newPage();
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto(pageUrl, { waitUntil: "domcontentloaded", timeout: 60_000 });
  const trigger = page.locator('button[aria-haspopup="menu"]').first();
  await trigger.waitFor({ state: "visible", timeout: 30_000 });
  await page.waitForFunction(() => !document.querySelector("[data-mobile-gateway-bootstrap]"), undefined, { timeout: 30_000 });
  await trigger.click({ timeout: 10_000 });

  const menu = page.locator('[role="menu"][aria-hidden="false"]');
  await menu.waitFor({ state: "visible", timeout: 10_000 });
  await menu.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished.catch(() => undefined)));
  });
  const box = await menu.boundingBox();
  assert.ok(box, "The open account menu has no visible bounds.");

  const metrics = await page.evaluate(() => {
    const triggerElement = document.querySelector('button[aria-haspopup="menu"]');
    const menuElement = document.querySelector('[role="menu"][aria-hidden="false"]');
    const identity = menuElement?.querySelector("[data-account-menu-identity]");
    if (!(triggerElement instanceof HTMLElement) || !(menuElement instanceof HTMLElement)) return null;
    const rect = (element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x, y, width, height };
    };
    const style = getComputedStyle(menuElement);
    return {
      viewport: { width: innerWidth, height: innerHeight, devicePixelRatio },
      document: { language: document.documentElement.lang, direction: document.documentElement.dir, theme: document.body.dataset.theme },
      trigger: rect(triggerElement),
      triggerExpanded: triggerElement.getAttribute("aria-expanded"),
      menu: rect(menuElement),
      menuStyle: {
        backgroundColor: style.backgroundColor,
        borderColor: style.borderColor,
        borderRadius: style.borderRadius,
        fontFamily: style.fontFamily,
        fontSize: style.fontSize,
        lineHeight: style.lineHeight,
        padding: style.padding,
        boxShadow: style.boxShadow,
      },
      identityText: identity?.textContent?.replace(/\s+/gu, " ").trim() ?? "",
      menuItems: [...menuElement.querySelectorAll('[role="menuitem"]')].map((item) => ({
        text: item.innerText.replace(/\s+/gu, " ").trim(),
        href: item instanceof HTMLAnchorElement ? item.getAttribute("href") : null,
        role: item.getAttribute("role"),
      })),
    };
  });
  assert.ok(metrics, "Could not inspect the account menu DOM.");
  assert.equal(metrics.triggerExpanded, "true");
  assert.ok(metrics.identityText.includes(syntheticEmail), "The account menu does not display the synthetic QA identity.");
  assert.deepEqual(metrics.menuItems.map((item) => item.href).filter(Boolean), [
    "/account/settings",
    "/account/update-password",
    "/contact",
  ]);

  await page.screenshot({ path: fullScreenshotPath, fullPage: false, animations: "disabled", scale: "device" });
  await page.screenshot({ path: menuScreenshotPath, clip: box, animations: "disabled", scale: "device" });
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(externalRequests, [], "The visual QA page requested a non-local resource.");

  process.stdout.write(`${JSON.stringify({
    pass: true,
    source: "Next.js isolated QA worktree; current shared account-menu source",
    interactionMethod: "Synthetic local session + Playwright browser click for screenshot; Android physical trusted-touch evidence is separately recorded",
    pageUrl,
    screenshotPaths: { full: fullScreenshotPath, menu: menuScreenshotPath },
    metrics,
    mockRequests,
    pageErrors,
    externalRequests,
  }, null, 2)}\n`);
} finally {
  if (context) await context.close();
  if (browser) await browser.close();
  await new Promise((resolve) => mockSupabase.close(resolve));
}
