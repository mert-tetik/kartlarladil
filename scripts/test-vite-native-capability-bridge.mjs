#!/usr/bin/env node
import assert from "node:assert/strict";
import { chromium } from "playwright";

const cdpUrl = process.env.FOXIESDECK_ANDROID_CDP_URL ?? "http://127.0.0.1:9223";
const appOrigin = new URL(process.env.FOXIESDECK_ANDROID_TEST_ORIGIN ?? "https://www.foxiesdeck.com").origin;
const timeoutMs = 5_000;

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
    assert.ok(page, "No already-running isolated Android Vite WebView target was found over CDP.");

    const result = await page.evaluate(async (requestTimeoutMs) => {
      const channel = window.FoxiesDeckNativeApp;
      if (!channel || typeof channel.postMessage !== "function") {
        throw new Error("Secure asynchronous native capability channel is unavailable in the Vite main frame.");
      }

      const request = (target, capability, method, args, timeoutMs) => new Promise((resolve, reject) => {
        const id = `bridge-test-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
        const previousHandler = target.onmessage;
        const supportsEventListeners = typeof target.addEventListener === "function";
        let timer;
        const handleResponse = (event) => {
          if (typeof event.data !== "string") return;
          let response;
          try {
            response = JSON.parse(event.data);
          } catch {
            return;
          }
          if (response.id !== id) return;
          cleanup();
          resolve(response);
        };
        const cleanup = () => {
          if (timer !== undefined) window.clearTimeout(timer);
          if (supportsEventListeners) target.removeEventListener?.("message", handleResponse);
          else target.onmessage = previousHandler;
        };
        if (supportsEventListeners) target.addEventListener("message", handleResponse);
        else target.onmessage = handleResponse;
        timer = window.setTimeout(() => {
          cleanup();
          reject(new Error(`Native bridge request timed out: ${capability}.${method}`));
        }, timeoutMs);
        target.postMessage(JSON.stringify({ id, capability, method, args }));
      });

      const happy = await request(channel, "loading", "getPerformanceDeviceInfo", [], requestTimeoutMs);
      const performanceDeviceInfo = typeof happy.result === "string"
        ? JSON.parse(happy.result)
        : happy.result;
      const denied = await request(channel, "loading", "executeArbitraryCode", [], requestTimeoutMs);

      const billingChannel = window.FoxiesDeckNativeBillingAsync;
      if (!billingChannel || typeof billingChannel.postMessage !== "function") {
        throw new Error("Secure asynchronous native billing channel is unavailable in the Vite main frame.");
      }
      const invalidBillingDetails = await new Promise((resolve, reject) => {
        const id = `billing-bridge-test-${Date.now()}`;
        const timer = window.setTimeout(() => {
          billingChannel.removeEventListener?.("message", handleBillingResponse);
          reject(new Error("Native billing bridge request timed out."));
        }, requestTimeoutMs);
        const handleBillingResponse = (event) => {
          if (typeof event.data !== "string") return;
          let response;
          try {
            response = JSON.parse(event.data);
          } catch {
            return;
          }
          if (response.id !== id) return;
          window.clearTimeout(timer);
          billingChannel.removeEventListener?.("message", handleBillingResponse);
          resolve(response);
        };
        billingChannel.addEventListener("message", handleBillingResponse);
        billingChannel.postMessage(JSON.stringify({ id, action: "getDetails", itemIdsJson: "" }));
      });
      const billingError = JSON.parse(invalidBillingDetails.response);

      const iframe = document.createElement("iframe");
      iframe.title = "native bridge frame-isolation probe";
      const iframeLoaded = new Promise((resolve) => iframe.addEventListener("load", resolve, { once: true }));
      iframe.src = "about:blank";
      document.body.appendChild(iframe);
      await iframeLoaded;
      await new Promise((resolve) => window.setTimeout(resolve, 100));

      const childChannel = iframe.contentWindow?.FoxiesDeckNativeApp;
      let childResponse = null;
      if (childChannel && typeof childChannel.postMessage === "function") {
        try {
          childResponse = await request(
            childChannel,
            "loading",
            "getPerformanceDeviceInfo",
            [],
            Math.min(900, requestTimeoutMs),
          );
        } catch (error) {
          if (!(error instanceof Error) || !error.message.includes("timed out")) throw error;
        }
      }
      iframe.remove();

      return {
        pageUrl: location.href,
        secureChannelAvailable: true,
        mainFrameReadOnlyCallReturned: Boolean(
          performanceDeviceInfo
          && typeof performanceDeviceInfo === "object"
          && Object.keys(performanceDeviceInfo).length > 0
          && !happy.error,
        ),
        unsupportedMethodRejected: typeof denied.error === "string" && !("result" in denied),
        billingValidationRejectedSafely: billingError.status === "error",
        legacySynchronousInterfaces: [
          "FoxiesDeckNativeBilling",
          "FoxiesDeckNativeEntry",
          "FoxiesDeckNativeLoading",
          "FoxiesDeckNativeSpeech",
          "FoxiesDeckNativeVibration",
        ].filter((name) => typeof window[name] !== "undefined"),
        childFrameChannelExposed: Boolean(childChannel),
        childFrameRequestReceivedNativeReply: childResponse !== null,
      };
    }, timeoutMs);

    assert.equal(result.secureChannelAvailable, true);
    assert.equal(result.mainFrameReadOnlyCallReturned, true, "Main-frame read-only native call did not round-trip.");
    assert.equal(result.unsupportedMethodRejected, true, "Unsupported native methods must fail closed.");
    assert.equal(result.billingValidationRejectedSafely, true, "Billing must reject malformed read-only details input without opening a purchase flow.");
    assert.deepEqual(result.legacySynchronousInterfaces, [], "Vite must not expose legacy synchronous JavaScript interfaces.");
    assert.equal(result.childFrameRequestReceivedNativeReply, false, "A subframe must not receive native capability replies.");
    console.log(JSON.stringify({ pass: true, ...result }, null, 2));
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
