#!/usr/bin/env node
import assert from "node:assert/strict";
import { createServer } from "vite";

const origin = "http://127.0.0.1:4175";
const server = await createServer({
  configFile: "vite.poc.config.ts",
  server: {
    host: "127.0.0.1",
    port: 4175,
    strictPort: true,
  },
});

try {
  await server.listen();

  const manifestResponse = await fetch(
    `${origin}/_vite-poc/__foxiesdeck_quiz_worker_catalog__.json`,
    { signal: AbortSignal.timeout(120_000) },
  );
  assert.equal(manifestResponse.status, 200, "dev quiz catalog manifest should be served");
  const manifest = await manifestResponse.json();
  assert.ok(Number.isInteger(manifest.cardCount) && manifest.cardCount > 0);
  assert.match(manifest.assets?.core ?? "", /^\/_vite-poc\/assets\/quiz-worker-catalog-core-/u);

  const coreResponse = await fetch(new URL(manifest.assets.core, origin), {
    signal: AbortSignal.timeout(120_000),
  });
  assert.equal(coreResponse.status, 200, "dev quiz catalog core should be served");
  const core = await coreResponse.json();
  assert.ok(Array.isArray(core));
  assert.equal(core.length, manifest.cardCount, "catalog manifest/card payload counts should match");
  assert.ok(core[0] && typeof core[0] === "object");

  console.log(`PASS Vite dev quiz catalog (${core.length} cards)`);
} finally {
  await server.close();
}
