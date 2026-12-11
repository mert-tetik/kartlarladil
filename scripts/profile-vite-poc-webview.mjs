const endpoint = process.env.FOXIESDECK_VITE_POC_CDP ?? "http://127.0.0.1:9222";
const timeoutMs = Number(process.env.FOXIESDECK_VITE_POC_PROFILE_TIMEOUT_MS ?? 60_000);
const targetResponse = await fetch(`${endpoint}/json`);
if (!targetResponse.ok) throw new Error(`DevTools target discovery failed with HTTP ${targetResponse.status}.`);
const targets = await targetResponse.json();
const target = targets.find((entry) => entry.type === "page" && entry.url.includes("/_vite-poc/"));
if (!target?.webSocketDebuggerUrl) throw new Error("No Android Vite PoC WebView page is available.");

const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener("open", resolve, { once: true });
  socket.addEventListener("error", reject, { once: true });
});

let nextId = 0;
const pending = new Map();
socket.addEventListener("message", (event) => {
  const message = JSON.parse(String(event.data));
  if (message.id === undefined) return;
  const entry = pending.get(message.id);
  if (!entry) return;
  pending.delete(message.id);
  if (message.error) entry.reject(new Error(message.error.message));
  else entry.resolve(message.result);
});

function send(method, params = {}) {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

try {
  await send("Profiler.enable");
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Profiler.start");

  const startedAt = Date.now();
  await send("Page.reload", { ignoreCache: true });
  let ready = false;
  while (!ready && Date.now() - startedAt < timeoutMs) {
    const response = await send("Runtime.evaluate", {
      expression: "window.__foxiesDeckVitePocMilestones?.some(({name}) => name === 'screen_interactive') === true",
      returnByValue: true,
    });
    ready = response.result?.value === true;
    if (!ready) await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!ready) throw new Error(`The actual interface did not become interactive within ${timeoutMs} ms.`);

  const { profile } = await send("Profiler.stop");
  const markerResponse = await send("Runtime.evaluate", {
    expression: "window.__foxiesDeckVitePocMilestones ?? []",
    returnByValue: true,
  });
  const sampledMicros = new Map();
  for (let index = 0; index < profile.samples.length; index += 1) {
    const nodeId = profile.samples[index];
    sampledMicros.set(nodeId, (sampledMicros.get(nodeId) ?? 0) + (profile.timeDeltas[index] ?? 0));
  }

  const nodeById = new Map(profile.nodes.map((node) => [node.id, node]));
  const topSamples = [...sampledMicros]
    .map(([nodeId, micros]) => {
      const frame = nodeById.get(nodeId)?.callFrame;
      return {
        sampledMs: Math.round(micros / 1000),
        functionName: frame?.functionName || "(anonymous)",
        url: frame?.url || "",
        line: frame?.lineNumber ?? -1,
      };
    })
    .sort((left, right) => right.sampledMs - left.sampledMs)
    .slice(0, 50);

  console.log(JSON.stringify({
    pageUrl: target.url,
    wallElapsedMs: Date.now() - startedAt,
    profilerDurationMs: Math.round((profile.endTime - profile.startTime) / 1000),
    sampleCount: profile.samples.length,
    markers: markerResponse.result?.value ?? [],
    topSamples,
  }, null, 2));
} finally {
  socket.close();
}
