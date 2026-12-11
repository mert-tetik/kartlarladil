#!/usr/bin/env node
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const DEFAULT_PACKAGE = "com.LigidTools.Glidecore.vitepoc";
const DEFAULT_ACTIVITY = ".LauncherActivity";
const TAG = "FoxiesDeckStartup";
const READY_TIMEOUT_MS = 90_000;
// Avoid spawning an adb/logcat subprocess ten times per second while measuring
// an already resource-constrained emulator. Milestone timestamps come from the
// app itself, so a 500 ms observation interval does not distort timings.
const POLL_INTERVAL_MS = 500;

function parseArgs(argv) {
  const values = new Map();
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    if (!key?.startsWith("--")) throw new Error(`Unexpected argument: ${key ?? ""}`);
    const value = argv[index + 1];
    if (!value || value.startsWith("--")) throw new Error(`Missing value for ${key}`);
    values.set(key.slice(2), value);
    index += 1;
  }

  const mode = values.get("mode");
  if (!mode || !["cold", "warm", "hot"].includes(mode)) {
    throw new Error("Pass --mode cold|warm|hot.");
  }
  const profile = values.get("profile");
  if (!profile || !["normal", "slow", "offline"].includes(profile)) {
    throw new Error("Pass --profile normal|slow|offline to identify the tested network profile.");
  }
  const iterations = Number(values.get("iterations") ?? "10");
  if (!Number.isInteger(iterations) || iterations < 10) {
    throw new Error("At least 10 iterations are required by the PoC test plan.");
  }
  const baseline = values.get("baseline") ?? "full";
  if (!["full", "native", "blank", "html", "react"].includes(baseline)) {
    throw new Error("Pass --baseline full|native|blank|html|react.");
  }

  return {
    mode,
    profile,
    iterations,
    baseline,
    cdpEnabled: values.get("cdp") === "true",
    detailedProfileEnabled: values.get("detailed-profile") === "true",
    packageName: values.get("package") ?? DEFAULT_PACKAGE,
    activityName: values.get("activity") ?? DEFAULT_ACTIVITY,
    expectedReady: values.get("ready-marker"),
    outputDirectory: path.resolve(values.get("output") ?? path.join(
      os.tmpdir(),
      "foxiesdeck-poc-benchmarks",
      new Date().toISOString().replace(/[:.]/g, "-"),
    )),
  };
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    timeout: options.timeoutMs ?? 30_000,
    windowsHide: true,
  });
  if (result.error) throw result.error;
  const stdout = result.stdout ?? "";
  const stderr = result.stderr ?? "";
  if (result.status !== 0 && !options.allowFailure) {
    throw new Error(`${command} ${args.join(" ")} failed (${result.status}): ${stderr || stdout}`);
  }
  return { stdout: stdout.trim(), stderr: stderr.trim(), status: result.status };
}

function adb(args, options) {
  return run("adb", args, options);
}

function adbShell(args, options) {
  return adb(["shell", ...args], options);
}

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function currentPid(packageName) {
  return adbShell(["pidof", packageName], { allowFailure: true }).stdout.split(/\s+/)[0] || null;
}

function getTopActivityRecord() {
  const output = adbShell(["dumpsys", "activity", "activities"]).stdout;
  const match = output.match(/topResumedActivity=ActivityRecord\{([^\s]+)\s+[^\s]+\s+([^\s}]+)\s/);
  return match ? { id: match[1], component: match[2] } : null;
}

function launchState(output) {
  return output.match(/^LaunchState:\s*(.+)$/m)?.[1]?.trim() ?? null;
}

function startTimes(output) {
  const totalTime = output.match(/^TotalTime:\s*(\d+)/m)?.[1];
  const waitTime = output.match(/^WaitTime:\s*(\d+)/m)?.[1];
  return {
    totalTimeMs: totalTime ? Number(totalTime) : null,
    waitTimeMs: waitTime ? Number(waitTime) : null,
    launchState: launchState(output),
  };
}

function parseLogMarkers(raw) {
  const native = [];
  const javascript = [];
  const navTiming = [];
  const pocStartupStages = [];
  let startupProfile = null;

  for (const line of raw.split(/\r?\n/)) {
    const nativeMatch = line.match(/stage=([a-z0-9_.-]+)\s+elapsed_ms=(\d+)(?:\s+process_elapsed_ms=(\d+))?/);
    if (nativeMatch) native.push({
      name: nativeMatch[1],
      elapsedMs: Number(nativeMatch[2]),
      processElapsedMs: nativeMatch[3] ? Number(nativeMatch[3]) : null,
    });

    const pocStartupMatch = line.match(/stage=(poc_[a-z0-9_.-]+)\s+process_elapsed_ms=(\d+)(.*)$/);
    if (pocStartupMatch) {
      const timings = {};
      for (const match of pocStartupMatch[3].matchAll(/([a-z][a-z0-9_]+)_ms=(\d+)/g)) {
        timings[match[1]] = Number(match[2]);
      }
      pocStartupStages.push({
        name: pocStartupMatch[1],
        processElapsedMs: Number(pocStartupMatch[2]),
        timings,
      });
    }

    const jsMatch = line.match(/stage=vite_poc_milestone\s+name=([a-z0-9_.-]+)\s+elapsed_ms=(\d+)\s+javascript_elapsed_ms=(\d+)/);
    if (jsMatch) javascript.push({
      name: jsMatch[1],
      elapsedMs: Number(jsMatch[2]),
      javascriptElapsedMs: Number(jsMatch[3]),
    });

    const timingMatch = line.match(/stage=web_navigation_timing\s+elapsed_ms=(\d+).*?timing=(\{.*\})\s*$/);
    if (timingMatch) {
      try {
        navTiming.push({ loggedAtMs: Number(timingMatch[1]), timing: JSON.parse(timingMatch[2]) });
      } catch {
        // Preserve startup evidence even if one navigation timing payload is malformed.
      }
    }

    const profileMatch = line.match(/stage=vite_poc_startup_profile\s+elapsed_ms=(\d+)(.*)$/);
    if (profileMatch) {
      const spans = {};
      for (const match of profileMatch[2].matchAll(/([a-z][a-z0-9_]+)_ms=(\d+|unavailable)/g)) {
        spans[match[1]] = match[2] === "unavailable" ? null : Number(match[2]);
      }
      startupProfile = {
        activityToVisibleMs: Number(profileMatch[1]),
        spans,
        visualStateFallback: /\bvisual_state_fallback=true\b/.test(profileMatch[2]),
      };
    }
  }

  if (startupProfile) {
    const backgroundStage = pocStartupStages.find((entry) => entry.name === "poc_webview_background_startup_ready");
    const uiStage = pocStartupStages.find((entry) => entry.name === "poc_webview_ui_startup_ready");
    const applicationCreatedStage = pocStartupStages.find((entry) => entry.name === "poc_application_created");
    const loaderFrameStage = native.find((entry) => entry.name === "native_loading_first_frame_presented");
    if (backgroundStage) {
      startupProfile.spans.webview_background_startup = backgroundStage.timings.background_startup ?? null;
      if (applicationCreatedStage) {
        startupProfile.spans.application_create_to_background_ready = Math.max(
          0,
          backgroundStage.processElapsedMs - applicationCreatedStage.processElapsedMs,
        );
      }
    }
    if (uiStage) {
      startupProfile.spans.webview_ui_startup = uiStage.timings.ui_startup ?? null;
      if (loaderFrameStage?.processElapsedMs !== null && loaderFrameStage?.processElapsedMs !== undefined) {
        startupProfile.spans.loader_frame_to_webview_ui_ready = Math.max(
          0,
          uiStage.processElapsedMs - loaderFrameStage.processElapsedMs,
        );
      }
    }
  }

  return { native, javascript, navTiming, pocStartupStages, startupProfile };
}

function isReady(markers, expectedReady) {
  return markers.javascript.some((entry) => entry.name === expectedReady)
    || markers.native.some((entry) => entry.name === expectedReady);
}

async function waitForReady(expectedReady, baseline) {
  const requiredMarker = expectedReady ?? (baseline === "native"
    ? "baseline_native_ready"
    : baseline === "blank"
      ? "baseline_blank_visual_state_ready"
      : baseline === "full"
        ? "startup_completed"
        : "screen_interactive");
  const started = Date.now();
  let raw = "";
  let markers = { native: [], javascript: [], navTiming: [], pocStartupStages: [], startupProfile: null };
  while (Date.now() - started < READY_TIMEOUT_MS) {
    raw = adb(["logcat", "-d", "-s", `${TAG}:I`]).stdout;
    markers = parseLogMarkers(raw);
    if (isReady(markers, requiredMarker)) return { raw, markers, timedOut: false };
    await delay(POLL_INTERVAL_MS);
  }
  return { raw, markers, timedOut: true };
}

function firstMatch(markers, names) {
  for (const name of names) {
    const match = markers.javascript.find((entry) => entry.name === name);
    if (match) return { valueMs: match.elapsedMs, source: `vite:${name}` };
    const nativeMatch = markers.native.find((entry) => entry.name === name);
    if (nativeMatch) return { valueMs: nativeMatch.elapsedMs, source: `android:${name}` };
  }
  return { valueMs: null, source: null };
}

function navigationFirstContentfulPaint(markers) {
  const record = markers.navTiming.at(-1);
  if (!record) return { valueMs: null, source: null };
  const relativeMs = record.timing.first_contentful_paint_ms;
  const pageStarted = markers.native.find((entry) => entry.name === "page_started");
  if (typeof relativeMs !== "number" || !pageStarted) return { valueMs: null, source: null };
  return { valueMs: Math.round(pageStarted.elapsedMs + relativeMs), source: "android-navigation-timing" };
}

function parseMemory(raw) {
  const totalPss = raw.match(/^\s*TOTAL PSS:\s*([\d,]+)/im)?.[1];
  const totalRss = raw.match(/\bTOTAL RSS:\s*([\d,]+)/im)?.[1];
  const javaHeap = raw.match(/^\s*Java Heap:\s*([\d,]+)/im)?.[1];
  const asKb = (value) => value ? Number(value.replaceAll(",", "")) : null;
  return { totalPssKb: asKb(totalPss), totalRssKb: asKb(totalRss), javaHeapKb: asKb(javaHeap) };
}

function parseGfx(raw, sampleWindowMs, measurementWindow) {
  const totalFrames = raw.match(/^\s*Total frames rendered:\s*(\d+)/im)?.[1];
  const jankyFrames = raw.match(/^\s*Janky frames:\s*(\d+)/im)?.[1];
  const jankPercent = raw.match(/^\s*Janky frames:\s*\d+\s*\(([\d.]+)%\)/im)?.[1];
  return {
    totalFrames: totalFrames ? Number(totalFrames) : null,
    jankyFrames: jankyFrames ? Number(jankyFrames) : null,
    jankPercent: jankPercent ? Number(jankPercent) : null,
    sampleWindowMs,
    measurementWindow,
    averageFps: totalFrames && sampleWindowMs > 0
      ? Math.round((Number(totalFrames) / (sampleWindowMs / 1000)) * 10) / 10
      : null,
    sourceAvailable: Boolean(totalFrames || jankyFrames),
  };
}

function percentile(values, fraction) {
  const sorted = values.filter(Number.isFinite).sort((left, right) => left - right);
  if (sorted.length === 0) return null;
  const index = Math.min(sorted.length - 1, Math.ceil(fraction * sorted.length) - 1);
  return sorted[index];
}

function summarize(samples, selector) {
  const values = samples.map(selector).filter((value) => Number.isFinite(value));
  return { count: values.length, medianMs: percentile(values, 0.5), p90Ms: percentile(values, 0.9) };
}

async function ensureReadyWarmup(packageName, component, expectedReady) {
  if (currentPid(packageName)) return;
  adb(["logcat", "-c"]);
  adbShell(["am", "start", "-W", "-n", component, "--ez", "native-loading-diagnostics", "true"]);
  const result = await waitForReady(expectedReady);
  if (result.timedOut) throw new Error("Warm-up launch did not reach the real interface readiness marker.");
}

async function runTrial(options, index) {
  const { mode, packageName, activityName, expectedReady, profile, baseline } = options;
  const component = `${packageName}/${activityName}`;
  let pidBefore = currentPid(packageName);
  let activityRecordBefore = null;

  if (mode === "cold") {
    adbShell(["am", "force-stop", packageName]);
    const stopStarted = Date.now();
    while (currentPid(packageName) && Date.now() - stopStarted < 5_000) await delay(100);
    pidBefore = currentPid(packageName);
    if (pidBefore) throw new Error(`Cold-start precondition failed: ${packageName} still has process ${pidBefore}.`);
  } else {
    await ensureReadyWarmup(packageName, component, expectedReady);
    pidBefore = currentPid(packageName);
    if (!pidBefore) throw new Error(`${mode} start precondition failed: app process is absent.`);
    if (mode === "hot" || mode === "warm") {
      activityRecordBefore = getTopActivityRecord();
      if (!activityRecordBefore || activityRecordBefore.component !== component) {
        throw new Error(`${mode} start precondition failed: ${component} is not the resumed Activity.`);
      }
    }
    adbShell(["input", "keyevent", "3"]);
    await delay(300);
    if (currentPid(packageName) !== pidBefore) {
      throw new Error(`${mode} start precondition failed: app process did not survive backgrounding.`);
    }
  }

  adb(["logcat", "-c"]);
  // Reset frame counters immediately before foreground launch so the captured
  // stats describe startup/resume work, not an arbitrary idle period later.
  adbShell(["dumpsys", "gfxinfo", packageName, "reset"], { allowFailure: true });
  const startArgs = ["shell", "am", "start", "-W", "-n", component];
  if (mode === "warm") startArgs.push("-f", "0x10008000"); // NEW_TASK | CLEAR_TASK: replace Activity, retain process.
  startArgs.push("--ez", "native-loading-diagnostics", "true");
  if (baseline !== "full") startArgs.push("--es", "vite-poc-baseline", baseline);
  if (options.cdpEnabled) startArgs.push("--ez", "vite-poc-enable-cdp", "true");
  if (options.detailedProfileEnabled) startArgs.push("--ez", "vite-poc-detailed-profile", "true");

  const startedAt = Date.now();
  const startResult = adb(startArgs, { timeoutMs: 120_000 });
  const launch = startTimes(startResult.stdout);
  // Android's LaunchState label can describe the retained task, not whether
  // the app process itself was warm. The PID and ActivityRecord checks below
  // are the authoritative classification for cold, warm, and hot launches.
  const pidAfterStart = currentPid(packageName);
  if (!pidAfterStart) throw new Error(`${mode} launch did not create a process for ${packageName}.`);
  if (mode !== "cold" && pidAfterStart !== pidBefore) {
    throw new Error(`${mode} launch changed process ${pidBefore} -> ${pidAfterStart}; its state is invalid for this category.`);
  }
  const activityRecordAfter = mode === "hot" || mode === "warm" ? getTopActivityRecord() : null;
  const activityIdentityPreserved = mode === "hot"
    && activityRecordBefore?.id === activityRecordAfter?.id
    && activityRecordAfter?.component === component;
  const activityInstanceRecreated = mode === "warm"
    && activityRecordBefore?.id !== activityRecordAfter?.id
    && activityRecordAfter?.component === component;
  if (mode === "hot" && !activityIdentityPreserved) {
    throw new Error(`hot launch did not retain the same ActivityRecord (${activityRecordBefore?.id ?? "missing"} -> ${activityRecordAfter?.id ?? "missing"}).`);
  }
  if (mode === "warm" && !activityInstanceRecreated) {
    throw new Error(`warm launch did not recreate the ActivityRecord (${activityRecordBefore?.id ?? "missing"} -> ${activityRecordAfter?.id ?? "missing"}).`);
  }

  const loaderScreenshotPath = index === 1 && packageName === DEFAULT_PACKAGE
    ? path.join(options.outputDirectory, `${packageName}-${profile}-${mode}-native-loader.png`)
    : null;
  if (loaderScreenshotPath) {
    const screenshot = execFileSync("adb", ["exec-out", "screencap", "-p"], { encoding: "buffer", windowsHide: true });
    await fs.writeFile(loaderScreenshotPath, screenshot);
  }

  let ready = {
    raw: "",
    markers: { native: [], javascript: [], navTiming: [], pocStartupStages: [], startupProfile: null },
    timedOut: false,
  };
  if (mode !== "hot") ready = await waitForReady(expectedReady, baseline);
  const elapsedWallMs = Date.now() - startedAt;
  const markers = ready.markers;
  const effectiveExpectedReady = expectedReady ?? (baseline === "full" ? "startup_completed" : undefined);
  const selectedReady = mode === "hot"
    ? { valueMs: launch.waitTimeMs, source: "activity-resume-wait-time; same ActivityRecord retained" }
    : firstMatch(markers, effectiveExpectedReady
      ? [effectiveExpectedReady, "screen_interactive", "baseline_blank_visual_state_ready", "baseline_native_ready", "startup_completed"]
      : ["screen_interactive", "baseline_blank_visual_state_ready", "baseline_native_ready", "startup_completed", "native_entry_visible", "native_entry_original_landing_ready", "offline_screen_visible"]);
  const firstDraw = mode === "hot"
    ? { valueMs: 0, source: "already-rendered-before-background; no redraw measured" }
    : firstMatch(markers, ["screen_first_draw", "native_loading_first_frame_presented", "baseline_blank_visual_state_ready", "startup_completed", "native_entry_visible", "native_entry_original_landing_ready", "offline_screen_visible"]);
  const nativeLoaderFirstFrame = mode === "hot"
    ? { valueMs: 0, source: "already-rendered-before-background; no redraw measured" }
    : firstMatch(markers, ["native_loading_first_frame_presented"]);
  const firstReactVisible = mode === "hot"
    ? { valueMs: 0, source: "already-rendered-before-background; no redraw measured" }
    : firstMatch(markers, ["startup_completed", "screen_interactive", "baseline_blank_visual_state_ready", "baseline_native_ready"]);
  const fcp = mode === "hot"
    ? { valueMs: 0, source: "already-rendered-before-background; no new document paint" }
    : firstMatch(markers, ["first_contentful_paint"]).valueMs !== null
      ? firstMatch(markers, ["first_contentful_paint"])
      : navigationFirstContentfulPaint(markers);

  const memoryRaw = adbShell(["dumpsys", "meminfo", packageName], { allowFailure: true }).stdout;
  const gfxRaw = adbShell(["dumpsys", "gfxinfo", packageName], { allowFailure: true }).stdout;
  const graphicsMeasurementWindow = mode === "hot" ? "launch-to-resume-sample" : "launch-to-ready";
  const systemLogs = adb(["logcat", "-d", "-s", "ActivityManager:E", "ActivityTaskManager:E"]).stdout;
  const packagePattern = options.packageName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const exactPackagePattern = `${packagePattern}(?=$|[\\s/:(])`;
  const anrLines = systemLogs.split(/\r?\n/).filter((line) =>
    new RegExp(`(?:ANR in ${exactPackagePattern}|Input dispatching timed out .*${exactPackagePattern})`, "i").test(line),
  );
  const pidAfterSample = currentPid(packageName);
  // The production install may contain a real signed-in session. Keep its
  // screens out of temporary benchmark artifacts; capture only the synthetic
  // PoC package for visual review.
  const screenshotPath = index === 1 && packageName === DEFAULT_PACKAGE
    ? path.join(options.outputDirectory, `${packageName}-${profile}-${mode}-sample.png`)
    : null;
  if (screenshotPath) {
    const screenshot = execFileSync("adb", ["exec-out", "screencap", "-p"], { encoding: "buffer", windowsHide: true });
    await fs.writeFile(screenshotPath, screenshot);
  }

  const row = {
    iteration: index,
    packageName,
    mode,
    profile,
    baseline,
    pidBefore,
    pidAfterStart,
    pidAfterSample,
    activityRecordBefore,
    activityRecordAfter,
    activityIdentityPreserved,
    activityInstanceRecreated,
    launch,
    elapsedWallMs,
    readinessTimedOut: ready.timedOut,
    anrDetected: anrLines.length > 0,
    anrEvidence: anrLines,
    readyMarker: selectedReady,
    firstDraw,
    nativeLoaderFirstFrame,
    firstReactVisible,
    firstContentfulPaint: fcp,
    memory: parseMemory(memoryRaw),
    graphics: parseGfx(gfxRaw, elapsedWallMs, graphicsMeasurementWindow),
    screenshotPath,
    nativeStages: markers.native,
    pocStartupStages: markers.pocStartupStages,
    javascriptMilestones: markers.javascript,
    startupProfile: markers.startupProfile,
    loaderScreenshotPath,
  };

  const logPath = path.join(options.outputDirectory, `${packageName}-${profile}-${baseline}-${mode}-${String(index).padStart(2, "0")}.log`);
  await fs.writeFile(logPath, ready.raw, "utf8");
  console.log(JSON.stringify({
    event: "trial",
    iteration: index,
    mode,
    profile,
    launchState: launch.launchState,
    activityIdentityPreserved,
    activityInstanceRecreated,
    amTotalTimeMs: launch.totalTimeMs,
    firstDrawMs: firstDraw.valueMs,
    firstDrawSource: firstDraw.source,
    nativeLoaderFirstFrameMs: nativeLoaderFirstFrame.valueMs,
    firstReactVisibleMs: firstReactVisible.valueMs,
    interactiveMs: selectedReady.valueMs,
    interactiveSource: selectedReady.source,
    pssKb: row.memory.totalPssKb,
    averageFps: row.graphics.averageFps,
    jankPercent: row.graphics.jankPercent,
    anrDetected: row.anrDetected,
    pidAfterSample,
    readinessTimedOut: ready.timedOut,
  }));
  return row;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  process.env.FOXIESDECK_BENCHMARK_PACKAGE = options.packageName;
  const deviceState = adb(["get-state"]).stdout;
  if (deviceState !== "device") throw new Error(`ADB device is not ready: ${deviceState}`);
  const installed = adbShell(["pm", "path", options.packageName], { allowFailure: true }).stdout;
  if (!installed.startsWith("package:")) throw new Error(`Package ${options.packageName} is not installed on the connected emulator.`);

  await fs.mkdir(options.outputDirectory, { recursive: true });
  const deviceProfile = {
    serial: adb(["get-serialno"]).stdout,
    wifiOn: adbShell(["settings", "get", "global", "wifi_on"]).stdout,
    mobileDataOn: adbShell(["settings", "get", "global", "mobile_data"]).stdout,
    emulatorNetwork: adb(["emu", "network", "status"]).stdout,
  };
  console.log(JSON.stringify({ event: "benchmark-start", ...options, deviceProfile }));

  const samples = [];
  const preconditionFailures = [];
  let attempts = 0;
  const maxAttempts = options.iterations * 2;
  while (samples.length < options.iterations && attempts < maxAttempts) {
    attempts += 1;
    try {
      samples.push(await runTrial(options, samples.length + 1));
    } catch (error) {
      const failure = {
        attempt: attempts,
        mode: options.mode,
        profile: options.profile,
        baseline: options.baseline,
        error: error instanceof Error ? error.message : "Unknown benchmark precondition failure.",
      };
      preconditionFailures.push(failure);
      console.log(JSON.stringify({ event: "trial-precondition-failed", ...failure }));
      adbShell(["am", "force-stop", options.packageName], { allowFailure: true });
      await delay(1_000);
    }
  }

  const summary = {
    packageName: options.packageName,
    mode: options.mode,
    profile: options.profile,
    baseline: options.baseline,
    iterationsRequested: options.iterations,
    attempts,
    preconditionFailures,
    targetReached: samples.length >= options.iterations,
    readinessTimeouts: samples.filter((sample) => sample.readinessTimedOut).length,
    anrCount: samples.filter((sample) => sample.anrDetected).length,
    startupWaits: Object.fromEntries(
      [...new Set(samples.flatMap((sample) => Object.keys(sample.startupProfile?.spans ?? {})))]
        .map((name) => [name, summarize(samples, (sample) => sample.startupProfile?.spans?.[name])]),
    ),
    amTotalTime: summarize(samples, (sample) => sample.launch?.totalTimeMs),
    amWaitTime: summarize(samples, (sample) => sample.launch?.waitTimeMs),
    firstDraw: summarize(samples, (sample) => sample.firstDraw?.valueMs),
    nativeLoaderFirstFrame: summarize(samples, (sample) => sample.nativeLoaderFirstFrame?.valueMs),
    firstReactVisible: summarize(samples, (sample) => sample.firstReactVisible?.valueMs),
    firstContentfulPaint: summarize(samples, (sample) => sample.firstContentfulPaint?.valueMs),
    interactiveReady: summarize(samples, (sample) => sample.readyMarker?.valueMs),
    memory: {
      medianPssKb: percentile(samples.map((sample) => sample.memory?.totalPssKb), 0.5),
      p90PssKb: percentile(samples.map((sample) => sample.memory?.totalPssKb), 0.9),
    },
    graphics: {
      measurement: "gfxinfo counters reset immediately before launch; captured at readiness (hot: immediately after resume)",
      samplesWithFrameData: samples.filter((sample) => sample.graphics?.sourceAvailable).length,
      medianAverageFps: percentile(samples.map((sample) => sample.graphics?.averageFps), 0.5),
      medianJankPercent: percentile(samples.map((sample) => sample.graphics?.jankPercent), 0.5),
      totalFrames: samples.reduce((sum, sample) => sum + (sample.graphics?.totalFrames ?? 0), 0),
      jankyFrames: samples.reduce((sum, sample) => sum + (sample.graphics?.jankyFrames ?? 0), 0),
    },
    samples,
    outputDirectory: options.outputDirectory,
    deviceProfile,
  };
  const summaryPath = path.join(options.outputDirectory, `${options.packageName}-${options.profile}-${options.baseline}-${options.mode}-summary.json`);
  await fs.writeFile(summaryPath, `${JSON.stringify(summary, null, 2)}\n`, "utf8");
  console.log(JSON.stringify({
    event: "benchmark-summary",
    summaryPath,
    packageName: summary.packageName,
    mode: summary.mode,
    profile: summary.profile,
    targetReached: summary.targetReached,
    attempts: summary.attempts,
    preconditionFailures: summary.preconditionFailures.length,
    readinessTimeouts: summary.readinessTimeouts,
    anrCount: summary.anrCount,
    amTotalTime: summary.amTotalTime,
    amWaitTime: summary.amWaitTime,
    firstDraw: summary.firstDraw,
    nativeLoaderFirstFrame: summary.nativeLoaderFirstFrame,
    firstReactVisible: summary.firstReactVisible,
    firstContentfulPaint: summary.firstContentfulPaint,
    interactiveReady: summary.interactiveReady,
    startupWaits: summary.startupWaits,
    memory: summary.memory,
    graphics: summary.graphics,
  }));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Benchmark failed.");
  process.exitCode = 1;
});
