import assert from "node:assert/strict";
import fs from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const mockPath = new URL("./qa-network-mock.js", import.meta.url);
const mockSource = await fs.readFile(mockPath, "utf8");

function loadMock() {
  const values = new Map();
  const document = { cookie: "" };
  const localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
  };
  const location = {
    href: "https://www.foxiesdeck.com/_vite-poc/",
    origin: "https://www.foxiesdeck.com",
  };
  const navigator = { sendBeacon: () => true };
  const window = {};

  vm.runInNewContext(mockSource, {
    window,
    document,
    localStorage,
    location,
    navigator,
    URL,
    Request,
    Response,
    Date,
    JSON,
    console,
    btoa,
    unescape,
    encodeURIComponent,
    Object,
    Map,
    Math,
  });

  return { window, document, navigator, values };
}

test("isolated QA mock serves only synthetic app/Supabase data and blocks external fetch", async () => {
  const { window, document, navigator, values } = loadMock();

  const bootstrapResponse = await window.fetch("https://www.foxiesdeck.com/api/mobile/v1/bootstrap");
  assert.equal(bootstrapResponse.status, 200);
  assert.equal((await bootstrapResponse.json()).authenticated, true);

  const leaderboardResponse = await window.fetch("https://www.foxiesdeck.com/api/leaderboard?mode=streaks");
  const leaderboard = await leaderboardResponse.json();
  assert.equal(leaderboard.mode, "streaks");
  assert.equal(leaderboard.viewer.streakPosition, 1);

  const versionedLeaderboard = await window.fetch("https://www.foxiesdeck.com/api/mobile/v1/leaderboard?mode=points");
  const versionedPayload = await versionedLeaderboard.json();
  assert.equal(versionedPayload.mode, "points");
  assert.equal(versionedPayload.viewer.userId, "00000000-0000-4000-8000-000000000033");

  const nativeLeaderboard = await window.fetch("https://www.foxiesdeck.com/api/mobile/v1/native/leaderboard?mode=medals");
  const nativePayload = await nativeLeaderboard.json();
  assert.equal(nativePayload.mode, "medals");
  assert.equal(nativePayload.viewer.medalsPosition, 1);

  const profilePreferenceResponse = await window.fetch("https://www.foxiesdeck.com/api/mobile/v1/profile", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ field: "preferred_language_code", value: "fr" }),
  });
  assert.equal(profilePreferenceResponse.status, 200);
  const loggedPreference = window.__FOXIESDECK_QA_PROFILE_PREFERENCE_REQUESTS__[0];
  assert.equal(loggedPreference.field, "preferred_language_code");
  assert.equal(loggedPreference.value, "fr");
  assert.equal(loggedPreference.status, 200);

  const authResponse = await window.fetch("https://foxiesdeck.invalid/auth/v1/user");
  const authUser = await authResponse.json();
  assert.equal(authUser.id, "00000000-0000-4000-8000-000000000033");
  assert.match(authUser.email, /\.invalid$/u);

  const externalResponse = await window.fetch("https://api.openai.com/v1/responses");
  assert.equal(externalResponse.status, 451);
  assert.equal((await externalResponse.json()).error, "qa_network_blocked");
  assert.equal(window.__FOXIESDECK_QA_NETWORK_LOG__.at(-1).service, "blocked-fetch");

  assert.equal(window.__FOXIESDECK_QA_ISOLATED__, true);
  assert.equal(navigator.sendBeacon("/api/analytics", "synthetic"), false);
  assert.throws(() => new window.WebSocket("wss://example.invalid"), /disabled/u);
  const cookieValue = document.cookie.match(/=base64-([^;]+)/u)?.[1];
  assert.ok(cookieValue);
  const cookieSession = JSON.parse(Buffer.from(cookieValue, "base64url").toString("utf8"));
  assert.match(cookieSession.user.email, /\.invalid$/u);
  assert.ok([...values.keys()].some((key) => key.startsWith("foxiesdeck:auth-profile:v1:")));
});
