#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createServer, preview } from "vite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputDirectory = process.env.FOXIESDECK_VITE_OUT_DIR ?? ".vite-browser-migration";
const reportPath = path.resolve(process.env.FOXIESDECK_VITE_ROUTE_SMOKE_REPORT
  ?? path.join(root, ".android-migration-artifacts", "vite-route-smoke.json"));
const baseUrl = "http://127.0.0.1:4174";
const routerBase = "/_vite-poc";
const useDevServer = process.env.FOXIESDECK_VITE_ROUTE_SMOKE_DEV === "1";
const localAppContentSecurityPolicy = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https: wss:; media-src 'self' blob: https:; frame-src 'self'; object-src 'none'; base-uri 'self'";
const routeCatalog = JSON.parse(await fs.readFile(path.join(root, "src/routing/route-catalog.json"), "utf8"));
const routeFilter = process.env.FOXIESDECK_VITE_ROUTE_SMOKE_PATH ?? null;

function resolveRoutePath(route) {
  return route.routerPath
    .replace(/:language/g, "en")
    .replace(/:character/g, "bella");
}

const allCases = routeCatalog.routes
  .filter((route) => route.status !== "excluded")
  .map((route) => ({ ...route, browserPath: `${routerBase}${resolveRoutePath(route)}` }));
const cases = routeFilter ? allCases.filter((route) => route.path === routeFilter) : allCases;
if (cases.length === 0) throw new Error(`No in-scope route matches FOXIESDECK_VITE_ROUTE_SMOKE_PATH=${routeFilter}`);

const server = useDevServer
  ? await createServer({
    configFile: path.join(root, "vite.poc.config.ts"),
    server: {
      host: "127.0.0.1",
      port: 4174,
      strictPort: true,
      headers: { "Content-Security-Policy": localAppContentSecurityPolicy },
    },
  })
  : await preview({
    configFile: path.join(root, "vite.poc.config.ts"),
    preview: {
      host: "127.0.0.1",
      port: 4174,
      strictPort: true,
      headers: { "Content-Security-Policy": localAppContentSecurityPolicy },
    },
  });

if (useDevServer) await server.listen();

let browser;
try {
  if (!useDevServer) await fs.access(path.join(root, outputDirectory, "index.html"));
  browser = await chromium.launch({ headless: true });
  const results = [];

  for (const routeCase of cases) {
    const context = await browser.newContext({
      viewport: { width: 412, height: 915 },
      serviceWorkers: "block",
    });
    const page = await context.newPage();
    await page.addInitScript(() => {
      window.__routeSmokeCspViolations = [];
      document.addEventListener("securitypolicyviolation", (event) => {
        if (event.violatedDirective.startsWith("frame-src")) {
          window.__routeSmokeCspViolations.push(event.blockedURI);
        }
      });
    });
    const pageErrors = [];
    const failedLocalRequests = [];
    const externalUiRequests = [];

    page.on("pageerror", (error) => pageErrors.push(error.message));
    page.on("requestfailed", (request) => {
      const url = new URL(request.url());
      if (url.origin === baseUrl && !url.pathname.startsWith("/api/")) {
        failedLocalRequests.push({ path: url.pathname, error: request.failure()?.errorText ?? "unknown" });
      }
    });
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.hostname === "remote-ui.invalid") return;
      if (url.origin !== baseUrl && !/supabase\.co$/i.test(url.hostname)) {
        externalUiRequests.push(`${url.origin}${url.pathname}`);
      }
    });

    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== baseUrl) return route.abort("blockedbyclient");
      if (url.pathname.startsWith("/api/")) return route.abort("blockedbyclient");
      return route.continue();
    });

    let navigationError = null;
    try {
      await page.goto(`${baseUrl}${routeCase.browserPath}`, { waitUntil: "domcontentloaded", timeout: 20_000 });
      await page.waitForFunction(() => document.body?.innerText?.trim().length > 0, undefined, { timeout: 12_000 });
      if (routeCase.feature === "offline") {
        await page.locator('iframe[data-offline-shell-frame="true"]').waitFor({ state: "attached", timeout: 5_000 });
        await page.waitForFunction(() => {
          const iframe = document.querySelector('iframe[data-offline-shell-frame="true"]');
          const frameDocument = iframe?.contentDocument;
          return frameDocument?.location.pathname === "/offline-shell/index.html"
            && frameDocument.readyState === "complete"
            && Boolean(frameDocument.body?.children.length);
        }, undefined, { timeout: 10_000 });
      }
      await page.waitForTimeout(250);
    } catch (error) {
      navigationError = error instanceof Error ? error.message : String(error);
    }

    const rendered = await page.evaluate(() => ({
      pathname: `${location.pathname}${location.search}`,
      hasMigrationPlaceholder: Boolean(document.querySelector("[data-local-route-migration-error]")),
      bodyText: document.body?.innerText?.replace(/\s+/g, " ").trim().slice(0, 240) ?? "",
      hasVisibleMain: Array.from(document.querySelectorAll("main,[role=main]"))
        .some((element) => element.getClientRects().length > 0),
    })).catch(() => ({ pathname: "", hasMigrationPlaceholder: false, bodyText: "", hasVisibleMain: false }));
    const externalFrameBlockedByCsp = await page.evaluate(async () => {
      const iframe = document.createElement("iframe");
      iframe.src = "https://remote-ui.invalid/native-bridge-probe";
      document.body.append(iframe);
      const deadline = performance.now() + 2_000;
      const blocked = await new Promise((resolve) => {
        const check = () => {
          if (window.__routeSmokeCspViolations?.some((uri) => uri.includes("remote-ui.invalid"))) {
            resolve(true);
          } else if (performance.now() >= deadline) {
            resolve(false);
          } else {
            window.setTimeout(check, 25);
          }
        };
        check();
      });
      iframe.remove();
      return blocked;
    }).catch(() => false);

    const result = {
      route: routeCase.path,
      requestedPath: routeCase.browserPath,
      ...rendered,
      externalFrameBlockedByCsp,
      navigationError,
      pageErrors,
      failedLocalRequests,
      externalUiRequests,
    };
    result.passes = !navigationError
      && !rendered.hasMigrationPlaceholder
      && externalFrameBlockedByCsp
      && pageErrors.length === 0
      && failedLocalRequests.length === 0
      && externalUiRequests.length === 0
      && rendered.bodyText.length > 0;
    results.push(result);
    console.log(`${result.passes ? "PASS" : "FAIL"} ${routeCase.path} -> ${rendered.pathname || "(no document)"}`);
    await context.close();
  }

  const report = {
    baseUrl,
    routeFilter,
    routeCount: cases.length,
    passed: results.filter((result) => result.passes).length,
    failed: results.filter((result) => !result.passes).length,
    results,
  };
  await fs.mkdir(path.dirname(reportPath), { recursive: true });
  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(`\n${report.passed}/${report.routeCount} route shells rendered; detailed report: ${reportPath}`);
  if (report.failed > 0) process.exitCode = 1;
} finally {
  await browser?.close();
  if (useDevServer) {
    await server.close();
  } else {
    await new Promise((resolve, reject) => server.httpServer.close((error) => error ? reject(error) : resolve()));
  }
}
