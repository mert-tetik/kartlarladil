#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { preview } from "vite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputDirectory = path.resolve(root, process.env.FOXIESDECK_VITE_OUT_DIR ?? ".vite-poc-dist");
const port = Number(process.env.FOXIESDECK_VITE_PREVIEW_PORT ?? "4176");
const origin = `http://127.0.0.1:${port}`;
const catalogGenerationLogs = [];
const originalConsoleInfo = console.info;
let server;

function request(pathname) {
  return new Promise((resolve, reject) => {
    const requestStartedAt = performance.now();
    const requestHandle = http.get(`${origin}${pathname}`, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => resolve({
        statusCode: response.statusCode,
        headers: response.headers,
        body: Buffer.concat(chunks),
        durationMs: performance.now() - requestStartedAt,
      }));
    });
    requestHandle.on("error", reject);
  });
}

try {
  const assetDirectory = path.join(outputDirectory, "assets");
  const manifestName = (await fs.readdir(assetDirectory))
    .find((name) => /^quiz-worker-catalog-manifest-[a-f0-9]+\.json$/u.test(name));
  assert.ok(manifestName, `expected a packaged quiz catalog manifest under ${assetDirectory}`);
  const manifest = JSON.parse(await fs.readFile(path.join(assetDirectory, manifestName), "utf8"));
  assert.ok(Number.isSafeInteger(manifest.cardCount) && manifest.cardCount > 0);

  console.info = (...values) => {
    const message = values.map(String).join(" ");
    if (message.startsWith("[vite-poc-quiz-catalog]")) catalogGenerationLogs.push(message);
    originalConsoleInfo(...values);
  };

  server = await preview({
    configFile: path.join(root, "vite.poc.config.ts"),
    preview: { host: "127.0.0.1", port, strictPort: true },
  });

  const rootResponse = await request("/_vite-poc/");
  assert.equal(rootResponse.statusCode, 200, "the packaged Vite root should be served");
  assert.match(rootResponse.headers["content-type"] ?? "", /text\/html/u);

  const manifestResponse = await request(`/_vite-poc/assets/${manifestName}`);
  assert.equal(manifestResponse.statusCode, 200, "the emitted manifest should be served from the output directory");
  const servedManifest = JSON.parse(manifestResponse.body.toString("utf8"));
  assert.equal(servedManifest.cardCount, manifest.cardCount);

  const coreUrl = servedManifest.assets?.core;
  assert.ok(typeof coreUrl === "string" && coreUrl.startsWith("/_vite-poc/assets/quiz-worker-catalog-core-"));
  assert.ok(coreUrl.endsWith(".json.gzbin"));
  const coreRelativePath = coreUrl.slice("/_vite-poc/".length);
  const coreAssetPath = path.resolve(outputDirectory, coreRelativePath);
  const relativeCorePath = path.relative(outputDirectory, coreAssetPath);
  assert.ok(relativeCorePath && !relativeCorePath.startsWith("..") && !path.isAbsolute(relativeCorePath));
  const packagedCore = await fs.readFile(coreAssetPath);
  const coreResponse = await request(coreUrl);
  assert.equal(coreResponse.statusCode, 200, "the compressed catalog should be served");
  assert.equal(coreResponse.headers["content-encoding"], "gzip");
  assert.equal(Number(coreResponse.headers["content-length"]), packagedCore.byteLength);
  assert.deepEqual(coreResponse.body, packagedCore, "preview must stream the exact immutable build asset bytes");
  assert.deepEqual(catalogGenerationLogs, [], "preview routes must not synchronously rebuild the full source catalog");

  console.log(JSON.stringify({
    result: "PASS",
    cardCount: manifest.cardCount,
    rootHtmlBytes: rootResponse.body.byteLength,
    rootResponseMs: Math.round(rootResponse.durationMs * 10) / 10,
    manifestResponseMs: Math.round(manifestResponse.durationMs * 10) / 10,
    coreAssetBytes: packagedCore.byteLength,
    coreResponseMs: Math.round(coreResponse.durationMs * 10) / 10,
    catalogRegenerationLogs: catalogGenerationLogs.length,
  }, null, 2));
} finally {
  console.info = originalConsoleInfo;
  await server?.close();
}
