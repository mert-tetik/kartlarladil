#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const debuggingUrl = process.env.FOXIESDECK_WEBVIEW_DEBUG_URL ?? "http://127.0.0.1:9222";
const appOrigin = process.env.FOXIESDECK_ANDROID_APP_ORIGIN ?? "https://www.foxiesdeck.com";
const reportPath = path.join(root, ".android-migration-artifacts", "vite-android-route-smoke.json");
const routeCatalog = JSON.parse(await fs.readFile(path.join(root, "src/routing/route-catalog.json"), "utf8"));
const routeSamples = {
  "/ai-practice/:language": "/ai-practice/en",
  "/ai-practice/:language/:character": "/ai-practice/en/gentle-companion",
  "/ai-practice/:language/character": "/ai-practice/en/character",
  "/ask/:language": "/ask/en",
};
const guestGatedRoutes = new Set([
  "/account/settings",
  "/account/subscription",
  "/account/update-password",
  "/create-card",
  "/daily-streak",
  "/image-translate",
  "/learn",
  "/learned",
  "/missions",
  "/my-cards",
  "/profile",
]);
const paths = routeCatalog.routes
  .filter((route) => route.status !== "excluded")
  .map((route) => routeSamples[route.routerPath] ?? route.routerPath);

const browser = await chromium.connectOverCDP(debuggingUrl);
try {
  const pages = browser.contexts().flatMap((context) => context.pages());
  const page = pages.find((candidate) => new URL(candidate.url()).pathname.startsWith("/_vite-poc/"));
  if (!page) throw new Error("No packaged Vite React WebView page is attached to the configured DevTools endpoint.");

  const results = [];
  const pageErrors = [];
  const nextUiRequests = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith("/_next/")) nextUiRequests.push(url.pathname);
  });

  for (const path of paths) {
    try {
      await page.evaluate((target) => location.assign(target), `${appOrigin}${path}`);
    } catch (error) {
      if (!(error instanceof Error) || !/Execution context was destroyed|navigation/i.test(error.message)) throw error;
    }
    const nativeOfflineShellRoute = path === "/~offline";
    const expectedPath = nativeOfflineShellRoute
      ? "/~offline"
      : path === "/"
        ? "/_vite-poc/"
        : `/_vite-poc${path}`;
    const guestRedirectPath = guestGatedRoutes.has(path) ? ["/_vite-poc/register", "/_vite-poc/login"] : null;
    await page.waitForFunction(({ expected, guestRedirect }) => (
      location.pathname === expected
      || (guestRedirect !== null && guestRedirect.includes(location.pathname))
    ), { expected: expectedPath, guestRedirect: guestRedirectPath }, { timeout: 20_000 });
    if (path === "/offline") {
      await page.waitForFunction(() => {
        const frameDocument = document.querySelector('iframe[data-offline-shell-frame="true"]')?.contentDocument;
        return Boolean(frameDocument?.body?.hasAttribute("data-offline-shell"));
      }, undefined, { timeout: 15_000 });
    } else if (nativeOfflineShellRoute) {
      await page.waitForFunction(() => document.body?.hasAttribute("data-offline-shell"), undefined, { timeout: 15_000 });
    }
    await page.waitForTimeout(150);

    const rendered = await page.evaluate(() => ({
      pathname: location.pathname,
      bodyHasContent: Boolean(document.body?.innerText?.trim()),
      authGatewayVisible: Boolean(document.querySelector("[data-mobile-auth-gateway]")),
      migrationPlaceholder: Boolean(document.querySelector("[data-local-route-migration-error]")),
      nativeOfflineShell: Boolean(document.body?.hasAttribute("data-offline-shell")),
      offlineShellLoaded: Boolean(
        document.querySelector('iframe[data-offline-shell-frame="true"]')?.contentDocument?.body
          ?.hasAttribute("data-offline-shell"),
      ),
    }));
    const result = {
      requestedPath: path,
      ...rendered,
      passed: (nativeOfflineShellRoute
        ? rendered.pathname === expectedPath && rendered.nativeOfflineShell
        : rendered.pathname.startsWith("/_vite-poc/"))
        && (rendered.bodyHasContent || rendered.offlineShellLoaded)
        && !rendered.migrationPlaceholder
        && (path !== "/offline" || rendered.offlineShellLoaded),
    };
    results.push(result);
    console.log(`${result.passed ? "PASS" : "FAIL"} ${path} -> ${rendered.pathname}`);
    if (!result.passed) console.log(JSON.stringify(result));
  }

  try {
    await page.evaluate((target) => location.assign(target), `${appOrigin}/_vite-poc/`);
  } catch (error) {
    if (!(error instanceof Error) || !/Execution context was destroyed|navigation/i.test(error.message)) throw error;
  }
  await page.waitForFunction(() => location.pathname === "/_vite-poc/", undefined, { timeout: 20_000 });

  const report = {
    routeCount: results.length,
    passed: results.filter((result) => result.passed).length,
    failed: results.filter((result) => !result.passed).length,
    pageErrors,
    nextUiRequests,
    results,
  };
  await fs.mkdir(path.dirname(reportPath), { recursive: true });
  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(JSON.stringify(report, null, 2));
  console.log(`Detailed route report: ${reportPath}`);
  if (report.failed || pageErrors.length || nextUiRequests.length) process.exitCode = 1;
} finally {
  await browser.close();
}
