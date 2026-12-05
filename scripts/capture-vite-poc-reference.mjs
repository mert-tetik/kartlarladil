import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";

const targetUrl = process.env.FOXIESDECK_REFERENCE_URL;
if (!targetUrl) throw new Error("Set FOXIESDECK_REFERENCE_URL to the page being inspected.");
const screenshotPath = path.join(os.tmpdir(), process.env.FOXIESDECK_REFERENCE_SCREENSHOT ?? "foxiesdeck-reference.png");
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 412, height: 684 }, deviceScaleFactor: 1 });
  await page.addInitScript(() => {
    Math.random = () => 0.5;
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  const startedAt = performance.now();
  const response = await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
  await page.getByRole("button", { name: "Start learning" }).waitFor({ state: "visible", timeout: 60_000 });
  await page.waitForFunction(() => !document.querySelector("[data-mobile-gateway-bootstrap]"), { timeout: 60_000 }).catch(() => undefined);
  await page.evaluate(() => document.fonts.ready);
  // Let the real intro's entrance animations and mascot artwork settle before
  // taking a visual reference; an early frame can make the UI look incomplete.
  await page.waitForTimeout(3_000);
  const state = await page.evaluate(() => ({
    title: document.title,
    url: location.href,
    scrollY,
    documentHeight: document.documentElement.scrollHeight,
    viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio },
    visibleText: document.body.innerText.slice(0, 900),
    paint: Object.fromEntries(performance.getEntriesByType("paint").map((entry) => [entry.name, Math.round(entry.startTime)])),
    nav: (() => { const entry = performance.getEntriesByType("navigation")[0]; return entry ? { responseStartMs: Math.round(entry.responseStart), domContentLoadedMs: Math.round(entry.domContentLoadedEventEnd) } : null; })(),
    images: { loaded: [...document.images].filter((image) => image.complete && image.naturalWidth > 0).length, broken: [...document.images].filter((image) => image.complete && image.naturalWidth === 0).map((image) => image.src) },
  }));
  await page.screenshot({ path: screenshotPath });
  console.log(JSON.stringify({ status: response?.status(), elapsedMs: Math.round(performance.now() - startedAt), state, errors: [...new Set(errors)].slice(0, 15), screenshotPath }, null, 2));
} finally {
  await browser.close();
}
