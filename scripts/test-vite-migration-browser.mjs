#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { preview } from "vite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputDirectory = process.env.FOXIESDECK_VITE_OUT_DIR ?? ".vite-browser-migration";
const absoluteOutputDirectory = path.resolve(root, outputDirectory);
const reportDirectory = process.env.FOXIESDECK_VITE_REPORT_DIR
  ? path.resolve(root, process.env.FOXIESDECK_VITE_REPORT_DIR)
  : path.join(root, ".android-migration-artifacts");
const baseUrl = "http://127.0.0.1:4173";
const harnessStartedAt = process.hrtime.bigint();
const elapsedHarnessMs = () => Number(process.hrtime.bigint() - harnessStartedAt) / 1e6;
const harnessDiagnostics = { previewReadyMs: null, browserLaunchMs: null, navigationCallStartMs: null, navigationCallEndMs: null, pageEvents: [], serverEvents: [] };

process.env.FOXIESDECK_VITE_OUT_DIR = outputDirectory;
const server = await preview({
  configFile: path.join(root, "vite.poc.config.ts"),
  preview: { host: "127.0.0.1", port: 4173, strictPort: true },
});
harnessDiagnostics.previewReadyMs = elapsedHarnessMs();
server.httpServer.prependListener("request", (request, response) => {
  if (request.url !== "/_vite-poc/") return;
  const event = { type: "request", atMs: elapsedHarnessMs(), method: request.method, path: request.url };
  harnessDiagnostics.serverEvents.push(event);
  response.once("finish", () => harnessDiagnostics.serverEvents.push({ type: "response_finish", atMs: elapsedHarnessMs(), statusCode: response.statusCode }));
});

let browser;
try {
  await fs.access(path.join(absoluteOutputDirectory, "index.html"));
  const browserLaunchStartedAt = elapsedHarnessMs();
  browser = await chromium.launch({ headless: true });
  harnessDiagnostics.browserLaunchMs = elapsedHarnessMs() - browserLaunchStartedAt;
  const context = await browser.newContext({
    viewport: { width: 412, height: 915 },
    deviceScaleFactor: 1,
    serviceWorkers: "block",
  });
  const page = await context.newPage();
  const pageErrors = [];
  const failedRequests = [];
  page.on("request", (request) => {
    if (request.isNavigationRequest()) harnessDiagnostics.pageEvents.push({ type: "navigation_request", atMs: elapsedHarnessMs(), url: request.url() });
  });
  page.on("response", (response) => {
    if (response.request().isNavigationRequest()) harnessDiagnostics.pageEvents.push({ type: "navigation_response", atMs: elapsedHarnessMs(), status: response.status(), url: response.url() });
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("requestfailed", (request) => {
    const url = new URL(request.url());
    if (url.origin === baseUrl && !url.pathname.startsWith("/api/")) {
      failedRequests.push({ path: url.pathname, error: request.failure()?.errorText ?? "unknown" });
    }
  });

  harnessDiagnostics.navigationCallStartMs = elapsedHarnessMs();
  await page.goto(`${baseUrl}/_vite-poc/`, { waitUntil: "domcontentloaded", timeout: 30_000 });
  harnessDiagnostics.navigationCallEndMs = elapsedHarnessMs();
  await page.waitForFunction(
    () => {
      const visible = (selector) => {
        const element = document.querySelector(selector);
        return Boolean(element && element.getClientRects().length && getComputedStyle(element).visibility !== "hidden");
      };
      return window.__foxiesDeckVitePocMilestones?.some((entry) => entry.name === "screen_interactive")
        && (visible("[data-mobile-auth-gateway]") || visible("[data-mobile-landing-dashboard]"));
    },
    undefined,
    { timeout: 30_000 },
  );

  const evidence = await page.evaluate(() => {
    const navigation = performance.getEntriesByType("navigation")[0];
    const resources = performance.getEntriesByType("resource");
    const critical = resources.filter((entry) => {
      const url = new URL(entry.name, location.href);
      return url.origin === location.origin && /\.(?:js|css|woff2?|ttf|otf|png|jpe?g|webp|avif|svg)$/i.test(url.pathname);
    });
    const categoryBytes = (pattern) => critical
      .filter((entry) => pattern.test(new URL(entry.name, location.href).pathname))
      .reduce((total, entry) => total + (entry.transferSize || entry.encodedBodySize || 0), 0);
    const jsBytes = categoryBytes(/\.js$/i);
    const cssBytes = categoryBytes(/\.css$/i);
    const fontBytes = categoryBytes(/\.(?:woff2?|ttf|otf)$/i);
    const imageBytes = categoryBytes(/\.(?:png|jpe?g|webp|avif|svg)$/i);
    const visibleImageUrls = new Set(Array.from(document.images)
      .filter((image) => {
        const bounds = image.getBoundingClientRect();
        if (!image.complete || image.naturalWidth === 0 || bounds.width === 0 || bounds.height === 0) return false;
        const left = Math.max(0, bounds.left);
        const right = Math.min(innerWidth, bounds.right);
        const top = Math.max(0, bounds.top);
        const bottom = Math.min(innerHeight, bounds.bottom);
        if (right <= left || bottom <= top) return false;

        const samplePoints = [
          [(left + right) / 2, (top + bottom) / 2],
          [left + (right - left) * 0.2, top + (bottom - top) * 0.2],
          [left + (right - left) * 0.8, top + (bottom - top) * 0.8],
        ];
        return samplePoints.some(([x, y]) => document.elementFromPoint(x, y) === image);
      })
      .map((image) => new URL(image.currentSrc || image.src, location.href).href));
    const criticalVisibleImageResources = critical.filter((entry) => visibleImageUrls.has(entry.name));
    const criticalVisibleMediaBytes = criticalVisibleImageResources
      .reduce((total, entry) => total + (entry.transferSize || entry.encodedBodySize || 0), 0);
    const bootstrapHtmlBytes = navigation?.transferSize || navigation?.encodedBodySize || 0;
    const criticalJsCssFontBytes = jsBytes + cssBytes + fontBytes;
    const criticalTransferBytes = bootstrapHtmlBytes
      + critical.reduce((total, entry) => total + (entry.transferSize || entry.encodedBodySize || 0), 0);
    const navigationTiming = navigation ? {
      startTime: navigation.startTime,
      responseStart: navigation.responseStart,
      responseEnd: navigation.responseEnd,
      domInteractive: navigation.domInteractive,
      domContentLoadedEventEnd: navigation.domContentLoadedEventEnd,
      loadEventEnd: navigation.loadEventEnd,
      duration: navigation.duration,
      transferSize: navigation.transferSize,
      encodedBodySize: navigation.encodedBodySize,
      decodedBodySize: navigation.decodedBodySize,
    } : null;
    const slowestResources = [...critical]
      .sort((left, right) => right.duration - left.duration)
      .slice(0, 15)
      .map((entry) => ({
        path: new URL(entry.name, location.href).pathname,
        type: entry.initiatorType,
        startTime: Math.round(entry.startTime),
        duration: Math.round(entry.duration),
        requestStart: Math.round(entry.requestStart),
        responseStart: Math.round(entry.responseStart),
        responseEnd: Math.round(entry.responseEnd),
        transferBytes: entry.transferSize,
        encodedBytes: entry.encodedBodySize,
        decodedBytes: entry.decodedBodySize,
      }));
    const budget = {
      criticalJsCssFontLimitBytes: 2.5 * 1024 * 1024,
      criticalVisibleMediaLimitBytes: 1 * 1024 * 1024,
      totalCriticalResourcesLimitBytes: 3.5 * 1024 * 1024,
      criticalJsCssFontBytes,
      criticalVisibleMediaBytes,
      totalCriticalResourcesBytes: criticalTransferBytes,
      passes: criticalJsCssFontBytes <= 2.5 * 1024 * 1024
        && criticalVisibleMediaBytes <= 1024 * 1024
        && criticalTransferBytes <= 3.5 * 1024 * 1024,
    };

    return {
      location: `${location.pathname}${location.search}`,
      title: document.title,
      navigationTiming,
      slowestResources,
      milestones: window.__foxiesDeckVitePocMilestones ?? [],
      dashboardVisible: Boolean(document.querySelector("[data-mobile-landing-dashboard]")),
      gatewayVisible: Boolean(document.querySelector("[data-mobile-auth-gateway]")),
      visibleFirstScreen: (() => {
        const selector = ["[data-mobile-auth-gateway]", "[data-mobile-landing-dashboard]"]
          .find((candidate) => {
            const element = document.querySelector(candidate);
            return Boolean(element && element.getClientRects().length && getComputedStyle(element).visibility !== "hidden");
          });
        return selector ?? null;
      })(),
      resourceCount: critical.length + (navigation ? 1 : 0),
      bootstrapHtmlBytes,
      criticalTransferBytes,
      budget,
      criticalResourceDetails: critical.map((entry) => ({
        path: new URL(entry.name, location.href).pathname,
        type: entry.initiatorType,
        transferBytes: entry.transferSize,
        encodedBytes: entry.encodedBodySize,
        decodedBytes: entry.decodedBodySize,
      })),
      jsBytes,
      cssBytes,
      fontBytes,
      imageBytes,
      visibleImageCount: visibleImageUrls.size,
      criticalVisibleMediaBytes,
      criticalVisibleImagePaths: criticalVisibleImageResources.map((entry) => new URL(entry.name, location.href).pathname),
      deferredPreloadRequestsBeforeGatewayDismissal: critical
        .map((entry) => new URL(entry.name, location.href).pathname)
        .filter((pathname) => /\/(?:day-streak\/opening-frames|quiz\/count-selection-frames|quiz\/presentation-selection)\//.test(pathname)),
      externalUiRequests: performance.getEntriesByType("resource")
        .map((entry) => new URL(entry.name, location.href))
        .filter((url) => url.origin !== location.origin && !/supabase\.co$/i.test(url.hostname))
        .map((url) => `${url.origin}${url.pathname}`),
    };
  });

  await fs.mkdir(reportDirectory, { recursive: true });
  const screenshotPath = path.join(reportDirectory, "vite-migration-browser-guest.png");
  await page.screenshot({ path: screenshotPath, fullPage: true });

  await page.locator("[data-mobile-auth-gateway]").evaluate((gateway) => gateway.remove());
  await page.waitForFunction(() => {
    const paths = performance.getEntriesByType("resource")
      .map((entry) => new URL(entry.name, location.href).pathname);
    return [
      /\/day-streak\/opening-frames\//,
      /\/quiz\/count-selection-frames\//,
      /\/quiz\/presentation-selection\//,
    ].every((pattern) => paths.some((pathname) => pattern.test(pathname)));
  }, undefined, { timeout: 15_000 });
  const deferredPreloadEvidence = await page.evaluate(() => {
    const paths = performance.getEntriesByType("resource")
      .map((entry) => new URL(entry.name, location.href).pathname);
    return {
      streakAtlasRequests: paths.filter((pathname) => pathname.includes("/day-streak/opening-frames/")).length,
      quizCountFrameRequests: paths.filter((pathname) => pathname.includes("/quiz/count-selection-frames/")).length,
      quizPresentationImageRequests: paths.filter((pathname) => pathname.includes("/quiz/presentation-selection/")).length,
    };
  });

  const report = { ...evidence, harnessDiagnostics, deferredPreloadEvidence, pageErrors, failedRequests, screenshotPath };
  console.log(JSON.stringify(report, null, 2));

  if (
    !evidence.visibleFirstScreen
    || !evidence.budget.passes
    || evidence.deferredPreloadRequestsBeforeGatewayDismissal.length > 0
    || !deferredPreloadEvidence.streakAtlasRequests
    || !deferredPreloadEvidence.quizCountFrameRequests
    || !deferredPreloadEvidence.quizPresentationImageRequests
    || pageErrors.length
    || failedRequests.length
    || evidence.externalUiRequests.length
  ) {
    process.exitCode = 1;
  }
  await context.close();
} finally {
  await browser?.close();
  await new Promise((resolve, reject) => server.httpServer.close((error) => error ? reject(error) : resolve()));
}
