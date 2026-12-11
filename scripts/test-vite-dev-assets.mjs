#!/usr/bin/env node
import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({
  configFile: "vite.poc.config.ts",
  server: {
    host: "127.0.0.1",
    port: 4174,
    strictPort: true,
  },
});

try {
  await server.listen();

  const serviceWorkerResponse = await fetch(
    "http://127.0.0.1:4174/_vite-poc/push-service-worker.js",
  );
  const serviceWorkerSource = await serviceWorkerResponse.text();
  assert.equal(serviceWorkerResponse.status, 200, "dev service worker should be served");
  assert.match(
    serviceWorkerResponse.headers.get("content-type") ?? "",
    /^text\/javascript/u,
    "service worker should use a JavaScript MIME type",
  );
  assert.equal(
    serviceWorkerResponse.headers.get("service-worker-allowed"),
    "/_vite-poc/",
    "dev service worker scope must remain isolated under the Vite app path",
  );
  assert.match(serviceWorkerSource, /addEventListener/u);

  const fontResponse = await fetch("http://127.0.0.1:4174/fonts/super-water.ttf");
  assert.equal(fontResponse.status, 200, "Super Water font should be served from public assets");
  assert.match(fontResponse.headers.get("content-type") ?? "", /^font\/ttf/u);
  assert.ok(Number(fontResponse.headers.get("content-length")) > 0);

  console.log("PASS Vite dev service worker and public font assets");
} finally {
  await server.close();
}
