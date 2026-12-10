#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const serial = process.env.FOXIESDECK_ANDROID_DEVICE_SERIAL ?? "emulator-5554";
const packageName = "com.LigidTools.Glidecore.vitefullqa2";
const appOrigin = "https://www.foxiesdeck.com";
const cdpPort = process.env.FOXIESDECK_ANDROID_BRIDGE_CDP_PORT ?? "9230";
const debugUrl = `http://127.0.0.1:${cdpPort}`;

function adb(args) {
  return execFileSync("adb", ["-s", serial, ...args], {
    encoding: "utf8",
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function require(condition, message) {
  if (!condition) throw new Error(message);
}

async function main() {
  const pid = adb(["shell", "pidof", packageName]).split(/\s+/u)[0];
  require(pid, "The isolated QA app must already be running; this probe will not launch or navigate it.");
  try {
    adb(["forward", "--remove", `tcp:${cdpPort}`]);
  } catch {
    // No earlier forwarding rule is expected on first use.
  }
  adb(["forward", `tcp:${cdpPort}`, `localabstract:webview_devtools_remote_${pid}`]);

  let browser = null;
  let debugTagPropertySet = false;
  try {
    const deadline = Date.now() + 10_000;
    let targetPage = null;
    while (Date.now() < deadline && !targetPage) {
      try {
        const response = await fetch(`${debugUrl}/json/list`);
        const targets = response.ok ? await response.json() : [];
        const target = targets.find((entry) => entry.type === "page" && entry.url.startsWith(`${appOrigin}/`));
        if (target) {
          browser = await chromium.connectOverCDP(debugUrl, { timeout: 5_000 });
          targetPage = browser.contexts().flatMap((context) => context.pages())
            .find((page) => page.url().startsWith(`${appOrigin}/`)) ?? null;
          if (!targetPage) {
            await browser.close();
            browser = null;
          }
        }
      } catch {
        // The WebView DevTools endpoint can appear a moment after process start.
      }
      if (!targetPage) await new Promise((resolve) => setTimeout(resolve, 250));
    }
    require(targetPage, "No FoxiesDeck Vite WebView page is available through the isolated QA CDP endpoint.");

    // Once attached, quarantine subsequent API and third-party requests. This probe
    // sends only a harmless native diagnostic capability and performs no app action.
    await targetPage.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== appOrigin) return route.abort("blockedbyclient");
      if (url.pathname.startsWith("/api/")) {
        return route.fulfill({ status: 204, headers: { "cache-control": "no-store" }, body: "" });
      }
      return route.continue();
    });
    await targetPage.waitForFunction(() => {
      const root = document.querySelector("#root");
      return Boolean(root?.childNodes.length) && (
        typeof window.__foxiesDeckVitePocReport === "function"
        || root?.textContent?.includes("could not safely start")
      );
    }, { timeout: 45_000 });

    try {
      adb(["shell", "setprop", "log.tag.FoxiesDeckBridge", "DEBUG"]);
      debugTagPropertySet = true;
    } catch {
      // Logging is supplementary; the WebView-level isolation assertions remain authoritative.
    }

    const report = await targetPage.evaluate(async () => {
      const mainChannel = window.FoxiesDeckNativeApp;
      const appScript = Array.from(document.scripts, (script) => script.src)
        .find((src) => /\/_vite-poc\/assets\/index-[A-Za-z0-9_-]+\.js$/u.test(src)) ?? null;
      const pageState = {
        url: `${location.origin}${location.pathname}`,
        title: document.title,
        viteRootMounted: Boolean(document.querySelector("#root")?.childNodes.length),
        appScript,
        mainBridgeAvailable: Boolean(mainChannel && typeof mainChannel.postMessage === "function"),
        billingBridgeAvailable: Boolean(window.FoxiesDeckNativeBillingAsync && typeof window.FoxiesDeckNativeBillingAsync.postMessage === "function"),
        mainFrameReportCallbackAvailable: typeof window.__foxiesDeckVitePocReport === "function",
      };
      if (!pageState.viteRootMounted) return { pageState, mainFrameReply: null, frameOwnBridge: null, frameParentAccess: null, frameParentBridgeReply: null };

      const awaitReply = (channel, id, timeoutMs = 1_000) => new Promise((resolve) => {
        let settled = false;
        const finish = (value) => {
          if (settled) return;
          settled = true;
          clearTimeout(timeout);
          channel.removeEventListener?.("message", onMessage);
          resolve(value);
        };
        const onMessage = (event) => {
          if (typeof event.data !== "string") return;
          try {
            const response = JSON.parse(event.data);
            if (response.id === id) finish({ received: true, hasError: typeof response.error === "string" });
          } catch {
            // Ignore unrelated bridge messages.
          }
        };
        const timeout = setTimeout(() => finish({ received: false }), timeoutMs);
        channel.addEventListener?.("message", onMessage);
      });
      const send = (channel, id) => channel.postMessage(JSON.stringify({
        id,
        capability: "loading",
        method: "logStage",
        args: ["bridge_frame_isolation_qa"],
      }));

      const mainId = `bridge-main-${Date.now()}`;
      let mainFrameReply = { received: false, skipped: true };
      if (mainChannel && typeof mainChannel.postMessage === "function") {
        const mainReply = awaitReply(mainChannel, mainId);
        send(mainChannel, mainId);
        mainFrameReply = await mainReply;
      }

      const frame = document.createElement("iframe");
      const frameParentRequestId = `bridge-frame-parent-${Date.now()}`;
      const frameParentAccessMessageId = `bridge-frame-access-${Date.now()}`;
      frame.setAttribute("sandbox", "allow-scripts allow-same-origin");
      const frameLoad = new Promise((resolve) => frame.addEventListener("load", () => resolve(undefined), { once: true }));
      frame.srcdoc = `<!doctype html><meta charset="utf-8"><script>
        window.addEventListener("message", function (event) {
          if (event.data !== "invoke-parent-bridge") return;
          const result = { id: ${JSON.stringify(frameParentAccessMessageId)}, parentBridgeAccessible: false, parentBillingBridgeAccessible: false, callReturned: false, errorName: null };
          try {
            const parentBridge = window.parent.FoxiesDeckNativeApp;
            result.parentBillingBridgeAccessible = Boolean(window.parent.FoxiesDeckNativeBillingAsync && typeof window.parent.FoxiesDeckNativeBillingAsync.postMessage === "function");
            result.parentBridgeAccessible = Boolean(parentBridge && typeof parentBridge.postMessage === "function");
            if (result.parentBridgeAccessible) {
              parentBridge.postMessage(JSON.stringify({
                id: ${JSON.stringify(frameParentRequestId)},
                capability: "loading",
                method: "logStage",
                args: ["bridge_frame_isolation_qa"]
              }));
              result.callReturned = true;
            }
          } catch (error) {
            result.errorName = error instanceof Error ? error.name : "unknown";
          }
          window.parent.postMessage(result, "*");
        });
      <\/script>`;
      frame.style.cssText = "position:fixed;left:-10px;top:-10px;width:1px;height:1px;opacity:0;pointer-events:none";
      document.body.append(frame);
      await frameLoad;

      const frameChannel = frame.contentWindow?.FoxiesDeckNativeApp;
      let frameOwnBridge = { injected: Boolean(frameChannel && typeof frameChannel.postMessage === "function"), reply: null };
      if (frameChannel && typeof frameChannel.postMessage === "function") {
        const frameId = `bridge-frame-own-${Date.now()}`;
        const frameReply = awaitReply(frameChannel, frameId);
        send(frameChannel, frameId);
        frameOwnBridge.reply = await frameReply;
      }

      const frameBillingChannel = frame.contentWindow?.FoxiesDeckNativeBillingAsync;
      const frameOwnBillingBridge = {
        injected: Boolean(frameBillingChannel && typeof frameBillingChannel.postMessage === "function"),
        reply: null,
      };
      if (frameBillingChannel && typeof frameBillingChannel.postMessage === "function") {
        const billingProbeId = `bridge-frame-billing-${Date.now()}`;
        const billingReply = awaitReply(frameBillingChannel, billingProbeId);
        frameBillingChannel.postMessage(JSON.stringify({ id: billingProbeId, action: "unsupported_frame_isolation_probe" }));
        frameOwnBillingBridge.reply = await billingReply;
      }

      const parentAccessResult = new Promise((resolve) => {
        const handler = (event) => {
          if (event.origin !== location.origin || event.data?.id !== frameParentAccessMessageId) return;
          window.removeEventListener("message", handler);
          resolve(event.data);
        };
        window.addEventListener("message", handler);
        setTimeout(() => {
          window.removeEventListener("message", handler);
          resolve({ received: false });
        }, 1_000);
      });
      const parentReply = mainChannel && typeof mainChannel.postMessage === "function"
        ? awaitReply(mainChannel, frameParentRequestId)
        : Promise.resolve({ received: false });
      frame.contentWindow?.postMessage("invoke-parent-bridge", location.origin);
      const frameParentAccess = await parentAccessResult;
      const frameParentBridgeReply = await parentReply;
      const mainFrameReportCallbackAvailable = typeof window.__foxiesDeckVitePocReport === "function";
      if (mainFrameReportCallbackAvailable) window.__foxiesDeckVitePocReport("bridge_frame_isolation_qa");
      frame.remove();

      return {
        pageState: { ...pageState, mainFrameReportCallbackAvailable },
        mainFrameReply,
        frameOwnBridge,
        frameOwnBillingBridge,
        frameParentAccess,
        frameParentBridgeReply,
      };
    });

    await new Promise((resolve) => setTimeout(resolve, 300));
    const bridgeLog = debugTagPropertySet
      ? adb(["logcat", "-d", "-v", "brief", "-s", "FoxiesDeckBridge:D"])
      : "";
    report.interpretation = {
      bridgeGlobalsHiddenFromMain: report.pageState?.mainBridgeAvailable === false && report.pageState?.billingBridgeAvailable === false,
      directSubframeNativeCallBlocked: report.frameOwnBridge?.injected !== true || report.frameOwnBridge?.reply?.received === false,
      directSubframeBillingCallBlocked: report.frameOwnBillingBridge?.injected !== true
        || report.frameOwnBillingBridge?.reply?.received === false,
      parentBridgeNotBorrowable: typeof report.frameParentAccess?.id === "string"
        && report.frameParentAccess?.parentBridgeAccessible === false
        && report.frameParentAccess?.parentBillingBridgeAccessible === false
        && report.frameParentBridgeReply?.received === false,
      mainFrameCanStillReachCapabilityModule: report.pageState?.mainFrameReportCallbackAvailable === true,
      mainFrameNativeDispatchConfirmed: bridgeLog.includes("method=reportVitePocMilestone result=accepted"),
    };
    report.nativeBridgeDispatchLogAvailable = debugTagPropertySet;
    report.pass = Boolean(report.pageState?.appScript)
      && report.pageState?.viteRootMounted === true
      && report.interpretation.bridgeGlobalsHiddenFromMain
      && report.interpretation.directSubframeNativeCallBlocked
      && report.interpretation.directSubframeBillingCallBlocked
      && report.interpretation.parentBridgeNotBorrowable
      && report.interpretation.mainFrameCanStillReachCapabilityModule
      && (!debugTagPropertySet || report.interpretation.mainFrameNativeDispatchConfirmed);
    const artifactDirectory = process.env.FOXIESDECK_MIGRATION_ARTIFACTS_DIR
      ?? "D:\\FoxiesDeckMigrationSupport\\artifacts";
    const artifactTimestamp = new Date().toISOString().replace(/[:.]/gu, "-");
    report.artifactPath = path.join(artifactDirectory, `native-bridge-frame-isolation-${artifactTimestamp}.json`);
    await fs.mkdir(artifactDirectory, { recursive: true });
    await fs.writeFile(report.artifactPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
    console.log(JSON.stringify(report, null, 2));
    require(report.pass, "Native bridge isolation probe failed or could not prove one of its scoped controls.");
  } finally {
    if (debugTagPropertySet) {
      try {
        adb(["shell", "setprop", "log.tag.FoxiesDeckBridge", ""]);
      } catch {
        // Resetting a diagnostic log tag must not mask the probe result.
      }
    }
    if (browser) await browser.close().catch(() => undefined);
    try {
      adb(["forward", "--remove", `tcp:${cdpPort}`]);
    } catch {
      // The forward may already have been removed if the app process restarted.
    }
  }
}

await main();
