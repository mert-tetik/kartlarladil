#!/usr/bin/env node
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const packageName = process.env.FOXIESDECK_VITE_POC_PACKAGE ?? "com.LigidTools.Glidecore.vitepoc";
const activityName = process.env.FOXIESDECK_VITE_POC_ACTIVITY ?? ".LauncherActivity";
const deviceSerial = process.env.FOXIESDECK_VITE_POC_DEVICE ?? "emulator-5554";
const baseline = process.env.FOXIESDECK_VITE_POC_BASELINE ?? "full";
if (!["full", "native", "blank", "html", "react"].includes(baseline)) {
  throw new Error("FOXIESDECK_VITE_POC_BASELINE must be full|native|blank|html|react.");
}

const outputDirectory = path.resolve(process.env.FOXIESDECK_VITE_POC_TRACE_DIR ?? path.join(os.tmpdir(), "foxiesdeck-vite-poc-perfetto"));
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const outputPath = path.join(outputDirectory, `${baseline}-${stamp}.perfetto-trace`);
const remoteTracePath = `/data/misc/perfetto-traces/foxiesdeck-vite-poc-${baseline}-${Date.now()}.perfetto-trace`;
const durationMs = Number(process.env.FOXIESDECK_VITE_POC_TRACE_DURATION_MS ?? "60_000");
const readyTimeoutMs = Number(process.env.FOXIESDECK_VITE_POC_READY_TIMEOUT_MS ?? "90000");
if (!Number.isFinite(durationMs) || durationMs < 30_000 || durationMs > 180_000) {
  throw new Error("FOXIESDECK_VITE_POC_TRACE_DURATION_MS must be between 30000 and 180000.");
}

function adb(args, options = {}) {
  return execFileSync("adb", ["-s", deviceSerial, ...args], {
    encoding: options.encoding ?? "utf8",
    input: options.input,
    windowsHide: true,
    timeout: options.timeoutMs ?? 30_000,
  }).toString().trim();
}

const config = `buffers { size_kb: 65536 fill_policy: RING_BUFFER }
duration_ms: ${durationMs}
data_sources {
  config {
    name: "linux.ftrace"
    ftrace_config {
      atrace_categories: "am"
      atrace_categories: "wm"
      atrace_categories: "gfx"
      atrace_categories: "view"
      atrace_categories: "webview"
      atrace_categories: "dalvik"
      atrace_categories: "input"
      atrace_categories: "res"
      atrace_categories: "sched"
      atrace_categories: "freq"
      atrace_categories: "idle"
      atrace_categories: "binder_driver"
      atrace_apps: "${packageName}"
    }
  }
}
data_sources { config { name: "android.surfaceflinger.frametimeline" } }
data_sources { config { name: "android.surfaceflinger.frame" } }
data_sources {
  config {
    name: "linux.process_stats"
    process_stats_config { scan_all_processes_on_start: true }
  }
}
data_sources { config { name: "linux.sys_stats" } }
`;

await fs.mkdir(outputDirectory, { recursive: true });
adb(["shell", "am", "force-stop", packageName]);
adb(["logcat", "-c"]);
const perfetto = spawn("adb", ["-s", deviceSerial, "shell", "perfetto", "--txt", "-c", "-", "-o", remoteTracePath], {
  stdio: ["pipe", "pipe", "pipe"],
  windowsHide: true,
});
let perfettoStdout = "";
let perfettoStderr = "";
perfetto.stdout.setEncoding("utf8").on("data", (chunk) => { perfettoStdout += chunk; });
perfetto.stderr.setEncoding("utf8").on("data", (chunk) => { perfettoStderr += chunk; });
const perfettoClosed = new Promise((resolve, reject) => {
  perfetto.once("error", reject);
  perfetto.once("close", (code) => code === 0
    ? resolve({ code, stdout: perfettoStdout, stderr: perfettoStderr })
    : reject(new Error(`Perfetto exited with ${code}: ${perfettoStderr || perfettoStdout}`)));
});
perfetto.stdin.end(config);
await new Promise((resolve) => setTimeout(resolve, 1_000));
if (perfetto.exitCode !== null) {
  throw new Error(`Perfetto exited before the app launch: ${perfettoStderr || perfettoStdout}`);
}

const launchOutput = adb([
  "shell", "am", "start", "-W", "-n", `${packageName}/${activityName}`,
  "--ez", "native-loading-diagnostics", "true",
  ...(baseline === "full" ? ["--ez", "vite-poc-detailed-profile", "true"] : []),
  ...(baseline === "full" && process.env.FOXIESDECK_VITE_POC_ENABLE_CDP === "1"
    ? ["--ez", "vite-poc-enable-cdp", "true"]
    : []),
  ...(baseline === "full" ? [] : ["--es", "vite-poc-baseline", baseline]),
], { timeoutMs: 120_000 });

const readyPattern = baseline === "native"
  ? /stage=baseline_native_ready/
  : baseline === "blank"
    ? /stage=baseline_blank_visual_state_ready/
    : baseline === "full"
      ? /stage=startup_completed/
      : /stage=vite_poc_milestone name=screen_interactive/;
const startedAt = Date.now();
let log = "";
while (Date.now() - startedAt < readyTimeoutMs) {
  log = adb(["logcat", "-d", "-s", "FoxiesDeckStartup:V", "FoxiesDeckMedia:V"]);
  if (readyPattern.test(log)) break;
  await new Promise((resolve) => setTimeout(resolve, 500));
}

if (!readyPattern.test(log)) {
  perfetto.kill("SIGINT");
  await perfettoClosed.catch(() => undefined);
  throw new Error(`Startup marker was not observed for baseline=${baseline}; inspect emulator logcat for the failure.`);
}

await new Promise((resolve) => setTimeout(resolve, 3_000));
const traceResult = await perfettoClosed;
execFileSync("adb", ["-s", deviceSerial, "pull", remoteTracePath, outputPath], { encoding: "utf8", windowsHide: true, timeout: 120_000 });

const finalLog = adb(["logcat", "-d", "-s", "FoxiesDeckStartup:V", "FoxiesDeckMedia:V"]);
const logPath = path.join(outputDirectory, `${baseline}-${stamp}.log`);
await fs.writeFile(logPath, finalLog, "utf8");
console.log(JSON.stringify({
  packageName,
  baseline,
  tracePath: outputPath,
  traceBytes: (await fs.stat(outputPath)).size,
  logPath,
  launchOutput,
  perfettoStdout: traceResult.stdout,
  perfettoStderr: traceResult.stderr,
  markerObserved: true,
}, null, 2));
