#!/usr/bin/env node
import { chromium } from "playwright";

const debuggingUrl = process.env.FOXIESDECK_WEBVIEW_DEBUG_URL ?? "http://127.0.0.1:9222";
const browser = await chromium.connectOverCDP(debuggingUrl);

try {
  const pages = browser.contexts().flatMap((context) => context.pages());
  const page = pages.find((candidate) => new URL(candidate.url()).pathname.startsWith("/_vite-poc/"));
  if (!page) throw new Error("No packaged Vite React WebView page is attached to the configured DevTools endpoint.");

  const evidence = await page.evaluate(async () => {
    const cspPolicy = document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content ?? null;
    const violations = [];
    const listener = (event) => {
      violations.push({ directive: event.violatedDirective, blockedUri: event.blockedURI });
    };
    document.addEventListener("securitypolicyviolation", listener);
    const probe = document.createElement("iframe");
    let probeLoaded = false;
    probe.addEventListener("load", () => { probeLoaded = true; }, { once: true });
    probe.src = "https://remote-ui.invalid/native-bridge-probe";
    document.body.append(probe);
    await new Promise((resolve) => setTimeout(resolve, 500));
    const probeDocumentUrl = (() => {
      try {
        return probe.contentWindow?.location.href ?? null;
      } catch {
        return "cross-origin";
      }
    })();
    probe.remove();
    document.removeEventListener("securitypolicyviolation", listener);

    const inventoryDatabase = await new Promise((resolve) => {
      const request = indexedDB.open("foxiesdeck-offline-v1");
      request.onerror = () => resolve({ available: false, stores: {} });
      request.onsuccess = () => {
        const database = request.result;
        const countRequests = {};
        for (const storeName of ["cards", "profiles"]) {
          if (database.objectStoreNames.contains(storeName)) {
            countRequests[storeName] = database.transaction(storeName, "readonly").objectStore(storeName).count();
          }
        }
        Promise.all(Object.entries(countRequests).map(async ([storeName, countRequest]) => [
          storeName,
          await new Promise((done) => {
            countRequest.onsuccess = () => done(countRequest.result);
            countRequest.onerror = () => done(null);
          }),
        ])).then((entries) => {
          database.close();
          resolve({ available: true, stores: Object.fromEntries(entries) });
        });
      };
    });

    return {
      pathname: location.pathname,
      hasLocalInventorySnapshot: localStorage.getItem("foxiesdeck:v3") !== null,
      cspPolicy,
      externalFrameBlocked: violations.some((violation) => violation.blockedUri.includes("remote-ui.invalid")),
      frameViolations: violations,
      externalFrameProbeLoaded: probeLoaded,
      externalFrameProbeDocumentUrl: probeDocumentUrl,
      inventoryDatabase,
    };
  });

  await page.evaluate(() => {
    location.assign(`${location.origin}/offline`);
  });
  await page.waitForFunction(() => {
    const frameDocument = document.querySelector('iframe[data-offline-shell-frame="true"]')?.contentDocument;
    return Boolean(frameDocument?.body?.hasAttribute("data-offline-shell"));
  }, undefined, { timeout: 20_000 });
  const offlineShell = await page.evaluate(() => ({
    pathname: location.pathname,
    localIframeLoaded: Boolean(
      document.querySelector('iframe[data-offline-shell-frame="true"]')?.contentDocument?.body
        ?.hasAttribute("data-offline-shell"),
    ),
  }));
  await page.evaluate(() => {
    location.assign(`${location.origin}/_vite-poc/`);
  });

  const report = { ...evidence, offlineShell };
  console.log(JSON.stringify(report, null, 2));
  if (
    !report.pathname.startsWith("/_vite-poc/")
    || !report.hasLocalInventorySnapshot
    || !report.cspPolicy?.includes("frame-src 'self'")
    || !report.externalFrameBlocked
    || !report.inventoryDatabase.available
    || !report.offlineShell.localIframeLoaded
  ) {
    process.exitCode = 1;
  }
} finally {
  await browser.close();
}
