#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const packageName = process.env.FOXIESDECK_VITE_POC_PACKAGE ?? "com.LigidTools.Glidecore.vitepoc";
const endpoint = process.env.FOXIESDECK_VITE_POC_CDP ?? "http://127.0.0.1:9222";
const localForwardPort = new URL(endpoint).port || "9222";
const outputDirectory = path.resolve(process.env.FOXIESDECK_VITE_POC_TRACE_DIR ?? path.join(os.tmpdir(), "foxiesdeck-vite-poc-devtools"));
const traceName = process.env.FOXIESDECK_VITE_POC_TRACE_NAME ?? `vite-poc-${new Date().toISOString().replace(/[:.]/g, "-")}`;
const timeoutMs = Number(process.env.FOXIESDECK_VITE_POC_TRACE_TIMEOUT_MS ?? 90_000);
const targetDiscoveryTimeoutMs = Number(process.env.FOXIESDECK_VITE_POC_CDP_DISCOVERY_TIMEOUT_MS ?? 60_000);

function adb(args) {
  return execFileSync("adb", args, { encoding: "utf8", windowsHide: true, timeout: 20_000 }).trim();
}

async function connectDebugger() {
  const startedAt = Date.now();
  let forwardedPid = null;
  while (Date.now() - startedAt < targetDiscoveryTimeoutMs) {
    try {
      const response = await fetch(`${endpoint}/json`, { signal: AbortSignal.timeout(700) });
      if (response.ok) {
        const targets = await response.json();
        if (targets.some((entry) => entry.type === "page" && entry.url.includes("/_vite-poc/"))) return targets;
      }
    } catch {
      // The WebView DevTools socket does not exist until the native WebView is constructed.
    }

    let pid = "";
    try {
      pid = adb(["shell", "pidof", packageName]).split(/\s+/)[0] ?? "";
    } catch {
      // The measured cold launch has not created its application process yet.
    }
    if (pid && pid !== forwardedPid) {
      try {
        execFileSync("adb", ["forward", `tcp:${localForwardPort}`, `localabstract:webview_devtools_remote_${pid}`], {
          encoding: "utf8",
          windowsHide: true,
          timeout: 5_000,
        });
        forwardedPid = pid;
      } catch {
        // Retry after WebView creates the abstract DevTools socket.
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`No Android Vite PoC WebView page appeared within ${targetDiscoveryTimeoutMs} ms.`);
}

const targets = await connectDebugger();
const target = targets.find((entry) => entry.type === "page" && entry.url.includes("/_vite-poc/"));
if (!target?.webSocketDebuggerUrl) throw new Error("No Vite PoC WebView page is available. Launch the diagnostic PoC APK first.");

const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener("open", resolve, { once: true });
  socket.addEventListener("error", reject, { once: true });
});

let nextId = 0;
const pending = new Map();
const network = new Map();
const traceComplete = new Promise((resolve) => {
  socket.addEventListener("message", (event) => {
    let message;
    try { message = JSON.parse(String(event.data)); } catch { return; }
    if (message.method === "Tracing.tracingComplete") {
      resolve(message.params);
      return;
    }
    const params = message.params ?? {};
    if (message.method === "Network.requestWillBeSent") {
      const request = params.request ?? {};
      let url;
      try {
        const parsed = new URL(request.url);
        url = { origin: parsed.origin, path: parsed.pathname };
      } catch {
        url = { origin: "[local-or-invalid]", path: "[redacted]" };
      }
      network.set(params.requestId, {
        requestId: params.requestId,
        method: request.method ?? "GET",
        url,
        type: params.type ?? "Other",
        initiator: params.initiator?.type ?? "other",
        requestTimestamp: params.timestamp,
      });
    } else if (message.method === "Network.responseReceived") {
      const request = network.get(params.requestId);
      if (request) {
        request.status = params.response?.status ?? null;
        request.mimeType = params.response?.mimeType ?? null;
        request.fromDiskCache = params.response?.fromDiskCache ?? false;
        request.fromServiceWorker = params.response?.fromServiceWorker ?? false;
        request.responseTimestamp = params.timestamp;
      }
    } else if (message.method === "Network.loadingFinished") {
      const request = network.get(params.requestId);
      if (request) {
        request.encodedDataLength = params.encodedDataLength ?? null;
        request.finishedTimestamp = params.timestamp;
      }
    }

    if (message.id === undefined) return;
    const action = pending.get(message.id);
    if (!action) return;
    pending.delete(message.id);
    if (message.error) action.reject(new Error(message.error.message));
    else action.resolve(message.result);
  });
});

function send(method, params = {}) {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

await fs.mkdir(outputDirectory, { recursive: true });
const tracePath = path.join(outputDirectory, `${traceName}.trace.json`);
const reportPath = path.join(outputDirectory, `${traceName}.json`);
let tracingStarted = false;
let profilerStarted = false;

try {
await send("Page.enable");
await send("Runtime.enable");
if (process.env.FOXIESDECK_VITE_POC_INSPECT_DOM === "1") {
  const inspection = await send("Runtime.evaluate", {
    expression: `(async () => {
      const describe = (element) => {
        if (!element) return null;
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        const ancestors = [];
        for (let current = element; current; current = current.parentElement) {
          const ancestorStyle = getComputedStyle(current);
          ancestors.push({
            tag: current.tagName,
            id: current.id || null,
            className: typeof current.className === 'string' ? current.className.slice(0, 100) : null,
            display: ancestorStyle.display,
            visibility: ancestorStyle.visibility,
            opacity: ancestorStyle.opacity,
            ariaHidden: current.getAttribute('aria-hidden'),
            inert: current.hasAttribute('inert'),
          });
        }
        return {
          tag: element.tagName,
          text: (element.innerText || element.getAttribute('aria-label') || '').trim().slice(0, 100),
          disabled: element.matches(':disabled'),
          rect: { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) },
          display: style.display,
          visibility: style.visibility,
          opacity: style.opacity,
          ariaHidden: element.getAttribute('aria-hidden'),
          inert: element.hasAttribute('inert'),
          ancestors,
        };
      };
      const gateway = document.querySelector('[data-mobile-auth-gateway]');
      const dashboard = document.querySelector('[data-mobile-landing-dashboard]');
      return {
        url: location.pathname,
        readyState: document.readyState,
        title: document.title,
        bodyText: (document.body.innerText || '').trim().slice(0, 500),
        authReady: [...document.querySelectorAll('[data-mobile-auth-gateway] button:not(:disabled),[data-mobile-auth-gateway] a[href],[data-mobile-auth-gateway] input:not(:disabled)')].map(describe),
        dashboardReady: [...document.querySelectorAll('[data-mobile-landing-dashboard] button:not(:disabled),[data-mobile-landing-dashboard] a[href],[data-mobile-landing-dashboard] input:not(:disabled)')].map(describe),
        gateway: describe(gateway),
        dashboard: describe(dashboard),
        nativeLandingReady: window.__foxiesDeckNativeLandingReady === true,
        visibilityState: document.visibilityState,
        hidden: document.hidden,
        hasFocus: document.hasFocus(),
        rafFiredWithin1s: await Promise.race([
          new Promise((resolve) => requestAnimationFrame(() => resolve(true))),
          new Promise((resolve) => setTimeout(() => resolve(false), 1_000)),
        ]),
        milestones: window.__foxiesDeckVitePocMilestones || [],
        performance: performance.getEntriesByType('navigation').map(({responseStart, responseEnd, domInteractive, domContentLoadedEventEnd, loadEventEnd}) => ({responseStart, responseEnd, domInteractive, domContentLoadedEventEnd, loadEventEnd})),
      };
    })()`,
    returnByValue: true,
    awaitPromise: true,
  });
  console.log(JSON.stringify(inspection.result?.value ?? null, null, 2));
  socket.close();
  process.exit(0);
}
await send("Network.enable", { maxTotalBufferSize: 16 * 1024 * 1024, maxResourceBufferSize: 4 * 1024 * 1024 });
  await send("Network.setCacheDisabled", { cacheDisabled: true });
  await send("Profiler.enable");
  await send("Profiler.start");
  profilerStarted = true;
  await send("Tracing.start", {
    transferMode: "ReturnAsStream",
    traceConfig: {
      recordMode: "recordUntilFull",
      includedCategories: [
        "devtools.timeline",
        "disabled-by-default-devtools.timeline",
        "disabled-by-default-devtools.timeline.frame",
        "disabled-by-default-v8.compile",
        "blink",
        "blink.user_timing",
        "loading",
        "toplevel",
        "v8",
        "gpu",
        "cc",
      ],
    },
  });
  tracingStarted = true;

  const startedAt = Date.now();
  if (process.env.FOXIESDECK_VITE_POC_PRESERVE_COLD_NAVIGATION === "1") {
    // Keep the first navigation caused by the measured cold application launch.
  } else if (process.env.FOXIESDECK_VITE_POC_PROFILE_QUERY === "1") {
    const diagnosticUrl = new URL(target.url);
    diagnosticUrl.searchParams.set("__poc_profile", "1");
    await send("Page.navigate", { url: diagnosticUrl.toString() });
  } else {
    await send("Page.reload", { ignoreCache: true });
  }
  let milestoneState = null;
  while (Date.now() - startedAt < timeoutMs) {
    const result = await send("Runtime.evaluate", {
      expression: "({ready:window.__foxiesDeckVitePocMilestones?.some(({name})=>name==='screen_interactive')===true, milestones:window.__foxiesDeckVitePocMilestones??[], profiles:window.__foxiesDeckVitePocReactProfiles??[]})",
      returnByValue: true,
    });
    milestoneState = result.result?.value ?? null;
    if (milestoneState?.ready) break;
    await new Promise((resolve) => setTimeout(resolve, 75));
  }
  if (!milestoneState?.ready) throw new Error(`React screen did not reach screen_interactive in ${timeoutMs} ms.`);

  const cpuProfile = profilerStarted ? (await send("Profiler.stop")).profile : null;
  profilerStarted = false;
  const traceDone = traceComplete;
  await send("Tracing.end");
  tracingStarted = false;
  const completed = await traceDone;
  if (!completed.stream) throw new Error("Chrome DevTools tracing completed without a readable stream.");

  const traceFile = await fs.open(tracePath, "w");
  try {
    let eof = false;
    while (!eof) {
      const chunk = await send("IO.read", { handle: completed.stream, size: 1024 * 1024 });
      const contents = chunk.base64Encoded
        ? Buffer.from(chunk.data, "base64")
        : Buffer.from(chunk.data, "utf8");
      await traceFile.write(contents);
      eof = chunk.eof === true;
    }
  } finally {
    await traceFile.close();
    await send("IO.close", { handle: completed.stream }).catch(() => undefined);
  }

  const sampledMicros = new Map();
  if (cpuProfile) {
    for (let index = 0; index < cpuProfile.samples.length; index += 1) {
      const nodeId = cpuProfile.samples[index];
      sampledMicros.set(nodeId, (sampledMicros.get(nodeId) ?? 0) + (cpuProfile.timeDeltas[index] ?? 0));
    }
  }
  const nodeById = new Map((cpuProfile?.nodes ?? []).map((node) => [node.id, node]));
  const topSamples = [...sampledMicros]
    .map(([nodeId, micros]) => {
      const frame = nodeById.get(nodeId)?.callFrame;
      return {
        sampledMs: Math.round(micros / 1000),
        functionName: frame?.functionName || "(anonymous)",
        url: frame?.url ? new URL(frame.url, target.url).pathname : "",
        line: frame?.lineNumber ?? -1,
      };
    })
    .sort((left, right) => right.sampledMs - left.sampledMs)
    .slice(0, 80);

  const report = {
    pagePath: new URL(target.url).pathname,
    elapsedMs: Date.now() - startedAt,
    profilerDurationMs: cpuProfile ? Math.round((cpuProfile.endTime - cpuProfile.startTime) / 1000) : null,
    tracePath,
    traceBytes: (await fs.stat(tracePath)).size,
    milestones: milestoneState.milestones,
    reactProfiles: milestoneState.profiles,
    network: [...network.values()].map(({ requestId, ...request }) => request),
    topSamples,
  };
  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(JSON.stringify({ ...report, reportPath }, null, 2));
} finally {
  if (profilerStarted) await send("Profiler.stop").catch(() => undefined);
  if (tracingStarted) await send("Tracing.end").catch(() => undefined);
  socket.close();
}
