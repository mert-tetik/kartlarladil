#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { chromium } from "playwright";

const serial = process.env.FOXIESDECK_ANDROID_DEVICE_SERIAL ?? "emulator-5554";
const packageName = "com.LigidTools.Glidecore.vitefullqa2";
const appOrigin = "https://www.foxiesdeck.com";
const appPath = "/_vite-poc/";
const workerPath = "/_vite-poc/__migration_test_root_sw__.js";
const debugUrl = process.env.FOXIESDECK_WEBVIEW_DEBUG_URL ?? "http://127.0.0.1:9223";
const apkPath = process.env.FOXIESDECK_VITE_MIGRATION_UPGRADE_APK;
let expectedChunk = process.env.FOXIESDECK_VITE_MIGRATION_EXPECTED_CHUNK ?? null;
const timeoutMs = 180_000;
const recoveryReadinessGraceMs = 20_000;
const cdpPort = new URL(debugUrl).port || "9223";
const runId = crypto.randomUUID();
const localSentinelKey = "__foxiesdeck_migration_sw_upgrade_qa__";
const cookieSentinelName = "fd_migration_sw_upgrade_qa";
const httpOnlyCookieSentinelName = "fd_migration_sw_upgrade_http_qa";
const databaseName = "foxiesdeck-offline-v1";
const guestSnapshotStorageKey = `${databaseName}:snapshot:guest`;
const draftSentinelKey = `__migration_sw_upgrade_qa__:${runId}`;
let lastForwardedPid = null;

function adb(args, options = {}) {
  return execFileSync("adb", ["-s", serial, ...args], {
    encoding: "utf8",
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
    ...options,
  }).trim();
}

function readPackageNetworkIsolation() {
  return {
    firewallChain3: adb(["shell", "cmd", "connectivity", "get-chain3-enabled"]).replace(/^chain:/, ""),
    packageNetworking: adb(["shell", "cmd", "connectivity", "get-package-networking-enabled", packageName])
      .split(":")
      .at(-1),
  };
}

function readPackagePid() {
  try {
    return adb(["shell", "pidof", packageName]).split(/\s+/)[0] || null;
  } catch {
    return null;
  }
}

function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function localEntrySemanticDigest(key, value) {
  const rawValue = String(value);
  if (key !== guestSnapshotStorageKey) return sha256(rawValue);
  try {
    const snapshot = JSON.parse(rawValue);
    if (!snapshot || typeof snapshot !== "object" || !snapshot.profile || typeof snapshot.profile !== "object"
      || !Array.isArray(snapshot.cards)) return sha256(rawValue);
    const withoutUpdatedAt = (record) => {
      if (!record || typeof record !== "object" || Array.isArray(record)) return record;
      const { updatedAt: _updatedAt, ...stableFields } = record;
      return stableFields;
    };
    return sha256(stableJson({
      ...snapshot,
      profile: withoutUpdatedAt(snapshot.profile),
      cards: snapshot.cards.map(withoutUpdatedAt),
    }));
  } catch {
    return sha256(rawValue);
  }
}

function verifyGuestSnapshotSemanticDigest() {
  const baseline = {
    profile: { id: "guest", nativeLanguage: "en", cardLanguage: "de", updatedAt: "2026-01-01T00:00:00.000Z" },
    cards: [{ key: "guest:synthetic-card", profileId: "guest", inventory: { cardId: "synthetic-card" }, card: { sourceKey: "de:A1:word:haus" }, updatedAt: "2026-01-01T00:00:00.000Z" }],
  };
  const timestampOnlyChange = structuredClone(baseline);
  timestampOnlyChange.profile.updatedAt = "2026-01-02T00:00:00.000Z";
  timestampOnlyChange.cards[0].updatedAt = "2026-01-02T00:00:00.000Z";
  const cardDataChange = structuredClone(timestampOnlyChange);
  cardDataChange.cards[0].card.sourceKey = "de:A1:word:wohnung";
  const languageChange = structuredClone(timestampOnlyChange);
  languageChange.profile.cardLanguage = "fr";
  const baselineJson = JSON.stringify(baseline);
  const timestampJson = JSON.stringify(timestampOnlyChange);
  const cardChangeJson = JSON.stringify(cardDataChange);
  const languageChangeJson = JSON.stringify(languageChange);
  const result = {
    timestampOnlyChangeIgnored: localEntrySemanticDigest(guestSnapshotStorageKey, baselineJson)
      === localEntrySemanticDigest(guestSnapshotStorageKey, timestampJson),
    cardDataChangeDetected: localEntrySemanticDigest(guestSnapshotStorageKey, baselineJson)
      !== localEntrySemanticDigest(guestSnapshotStorageKey, cardChangeJson),
    languageChangeDetected: localEntrySemanticDigest(guestSnapshotStorageKey, baselineJson)
      !== localEntrySemanticDigest(guestSnapshotStorageKey, languageChangeJson),
    unrelatedKeyRemainsByteStrict: localEntrySemanticDigest("foxiesdeck:v3", baselineJson)
      !== localEntrySemanticDigest("foxiesdeck:v3", timestampJson),
  };
  if (Object.values(result).some((passed) => passed !== true)) {
    throw new Error("Guest snapshot semantic-diff self-test failed.");
  }
  return result;
}

function cookieIdentity(cookie) {
  return JSON.stringify([cookie.name, cookie.domain, cookie.path, cookie.httpOnly, cookie.secure, cookie.sameSite]);
}

function summarizeIndexedDbChanges(beforeDatabases, afterDatabases) {
  return beforeDatabases.flatMap((beforeDatabase) => {
    const afterDatabase = afterDatabases.find((database) => database.name === beforeDatabase.name);
    return Object.entries(beforeDatabase.stores).map(([storeName, beforeRows]) => {
      const afterRows = afterDatabase?.stores?.[storeName] ?? [];
      const rowMap = (rows) => new Map(rows.map((row, index) => {
        const key = row?.key ?? row?.id ?? row?.card_source_key ?? row?.sourceKey ?? row?.profileId ?? `index:${index}`;
        return [sha256(JSON.stringify(key)), row];
      }));
      const beforeMap = rowMap(Array.isArray(beforeRows) ? beforeRows : []);
      const afterMap = rowMap(Array.isArray(afterRows) ? afterRows : []);
      let unchangedRows = 0;
      let changedRows = 0;
      let removedRows = 0;
      const changedFieldNames = new Set();
      for (const [key, beforeRow] of beforeMap) {
        if (!afterMap.has(key)) removedRows += 1;
        else if (sha256(JSON.stringify(afterMap.get(key))) !== sha256(JSON.stringify(beforeRow))) {
          changedRows += 1;
          const afterRow = afterMap.get(key);
          for (const field of new Set([...Object.keys(beforeRow ?? {}), ...Object.keys(afterRow ?? {})])) {
            if (JSON.stringify(beforeRow?.[field]) !== JSON.stringify(afterRow?.[field])) changedFieldNames.add(field);
          }
        }
        else unchangedRows += 1;
      }
      let addedRows = 0;
      for (const key of afterMap.keys()) if (!beforeMap.has(key)) addedRows += 1;
      return {
        database: beforeDatabase.name,
        store: storeName,
        beforeRows: beforeMap.size,
        afterRows: afterMap.size,
        unchangedRows,
        changedRows,
        changedFieldNames: [...changedFieldNames].sort(),
        removedRows,
        addedRows,
      };
    });
  });
}

function existingIndexedDbRowsPreserved(beforeDatabases, afterDatabases, runId, draftSentinelKey) {
  const identityFor = (row, index) => {
    const identity = row?.key ?? row?.id ?? row?.card_source_key ?? row?.sourceKey ?? row?.profileId ?? `index:${index}`;
    return sha256(JSON.stringify(identity));
  };
  const comparable = (row, databaseName, storeName) => {
    if (databaseName !== "foxiesdeck-offline-v1" || storeName !== "profiles" || !row || typeof row !== "object") {
      return row;
    }
    const { updatedAt: _updatedAt, ...stableFields } = row;
    return stableFields;
  };

  return beforeDatabases.every((beforeDatabase) => {
    const afterDatabase = afterDatabases.find((database) => database.name === beforeDatabase.name);
    if (!afterDatabase || afterDatabase.version !== beforeDatabase.version) return false;
    return Object.entries(beforeDatabase.stores).every(([storeName, beforeRows]) => {
      const afterRows = afterDatabase.stores?.[storeName];
      if (!Array.isArray(beforeRows) || !Array.isArray(afterRows)) return false;
      const beforeByIdentity = new Map(beforeRows.map((row, index) => [identityFor(row, index), row]));
      const matchedAfterIdentities = new Set();
      for (const [identity, beforeRow] of beforeByIdentity) {
        const afterIndex = afterRows.findIndex((row, index) => identityFor(row, index) === identity);
        if (afterIndex < 0) return false;
        const afterRow = afterRows[afterIndex];
        if (sha256(JSON.stringify(comparable(beforeRow, beforeDatabase.name, storeName)))
          !== sha256(JSON.stringify(comparable(afterRow, beforeDatabase.name, storeName)))) return false;
        matchedAfterIdentities.add(identity);
      }
      const extraRows = afterRows.filter((row, index) => !matchedAfterIdentities.has(identityFor(row, index)));
      if (extraRows.length === 0) return true;
      return beforeDatabase.name === "foxiesdeck-offline-v1"
        && storeName === "drafts"
        && extraRows.every((row) => row?.key === draftSentinelKey && row?.qaMarker === runId);
    });
  });
}

function readPackageVersion() {
  const output = adb(["shell", "dumpsys", "package", packageName]);
  const versionCode = Number(output.match(/versionCode=(\d+)/)?.[1]);
  const versionName = output.match(/versionName=([^\s]+)/)?.[1] ?? null;
  if (!Number.isFinite(versionCode)) throw new Error("Could not read the isolated QA package version.");
  return { versionCode, versionName };
}

function readExpectedViteChunkFromApk(apk) {
  const entries = execFileSync("jar", ["tf", apk], {
    encoding: "utf8",
    windowsHide: true,
    maxBuffer: 32 * 1024 * 1024,
  });
  const match = entries.match(/^assets\/foxiesdeck-vite\/assets\/(index-[A-Za-z0-9_-]+\.js)$/m);
  if (!match) throw new Error("Could not find the bundled Vite entry chunk in the upgrade APK.");
  return match[1];
}

async function connectToAppPage(waitTimeoutMs = timeoutMs) {
  const deadline = Date.now() + waitTimeoutMs;
  let lastError = "No WebView page target yet.";
  while (Date.now() < deadline) {
    try {
      const currentPid = adb(["shell", "pidof", packageName]).split(/\s+/)[0];
      if (currentPid && currentPid !== lastForwardedPid) {
        try {
          adb(["forward", "--remove", `tcp:${cdpPort}`]);
        } catch {
          // A missing stale forward is expected on the first attachment.
        }
        adb(["forward", `tcp:${cdpPort}`, `localabstract:webview_devtools_remote_${currentPid}`]);
        lastForwardedPid = currentPid;
      }
      const targetResponse = await fetch(`${debugUrl}/json/list`);
      const targets = targetResponse.ok ? await targetResponse.json() : [];
      const target = targets.find((candidate) => candidate.type === "page"
        && candidate.url.startsWith(`${appOrigin}/`));
      if (target) {
        const browser = await chromium.connectOverCDP(debugUrl, { timeout: 5_000 });
        const pages = browser.contexts().flatMap((context) => context.pages());
        const page = pages.find((candidate) => candidate.url().startsWith(`${appOrigin}/`));
        if (page) return { browser, page, target };
        await browser.close();
        lastError = "CDP target exists, but Playwright did not attach to its page.";
      }
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await new Promise((resolve) => setTimeout(resolve, 750));
  }
  throw new Error(`Timed out waiting for the QA WebView CDP page: ${lastError}`);
}

async function snapshotStorage(page) {
  const browserState = await page.evaluate(async () => {
    const localEntries = Object.fromEntries(Array.from({ length: localStorage.length }, (_, index) => {
      const key = localStorage.key(index);
      return key === null ? null : [key, localStorage.getItem(key)];
    }).filter(Boolean));
    const cookies = document.cookie.split(";").map((part) => part.trim()).filter(Boolean).sort();
    const databases = typeof indexedDB.databases === "function" ? await indexedDB.databases() : [];
    const indexedDb = [];
    for (const metadata of databases) {
      if (!metadata.name) continue;
      const database = await new Promise((resolve) => {
        const request = indexedDB.open(metadata.name);
        request.onerror = () => resolve(null);
        request.onsuccess = () => resolve(request.result);
      });
      if (!database) continue;
      const stores = {};
      for (const storeName of Array.from(database.objectStoreNames)) {
        const values = await new Promise((resolve) => {
          const transaction = database.transaction(storeName, "readonly");
          const request = transaction.objectStore(storeName).getAll();
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => resolve(null);
        });
        stores[storeName] = values;
      }
      indexedDb.push({ name: database.name, version: database.version, stores });
      database.close();
    }
    return { localEntries, cookies, indexedDb };
  });
  const browserCookies = await page.context().cookies(appOrigin);
  return {
    ...browserState,
    browserCookies: browserCookies.map(({ name, value, domain, path: cookiePath, httpOnly, secure, sameSite, expires }) => ({
      name,
      domain,
      path: cookiePath,
      httpOnly,
      secure,
      sameSite,
      persistent: expires > 0,
      valueDigest: sha256(value),
    })),
  };
}

async function seedQaStorageAndRootWorker(page) {
  const existingCookies = await page.context().cookies(appOrigin);
  if (existingCookies.some((cookie) => cookie.name === httpOnlyCookieSentinelName)) {
    throw new Error("Reserved HttpOnly test cookie already exists.");
  }
  const result = await page.evaluate(async ({ runId, localSentinelKey, cookieSentinelName, databaseName, draftSentinelKey, workerPath }) => {
    if (localStorage.getItem(localSentinelKey) !== null) throw new Error("Reserved localStorage test key already exists.");
    if (document.cookie.split(";").some((part) => part.trim().startsWith(`${cookieSentinelName}=`))) {
      throw new Error("Reserved cookie test key already exists.");
    }
    const priorRegistrations = await navigator.serviceWorker.getRegistrations();
    const rootRegistration = priorRegistrations.find((registration) => registration.scope === `${location.origin}/`);
    if (rootRegistration) throw new Error("A root-scope registration already exists; refusing to replace it.");

    const databases = typeof indexedDB.databases === "function" ? await indexedDB.databases() : [];
    if (!databases.some((database) => database.name === databaseName)) {
      throw new Error("Existing offline inventory database is unavailable; refusing to create or upgrade it for this test.");
    }
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open(databaseName);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    if (!database.objectStoreNames.contains("drafts")) {
      database.close();
      throw new Error("Existing offline inventory database has no drafts store; refusing a schema change.");
    }
    const store = database.transaction("drafts", "readonly").objectStore("drafts");
    const existingDraft = await new Promise((resolve, reject) => {
      const request = store.get(draftSentinelKey);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    if (existingDraft !== undefined) {
      database.close();
      throw new Error("Reserved IndexedDB test key already exists.");
    }
    const transaction = database.transaction("drafts", "readwrite");
    const complete = new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
    transaction.objectStore("drafts").put({ key: draftSentinelKey, profileId: "__migration_qa_only__", qaMarker: runId });
    await complete;
    database.close();

    localStorage.setItem(localSentinelKey, runId);
    document.cookie = `${cookieSentinelName}=${runId}; Path=/; Max-Age=3600; Secure; SameSite=Lax`;
    const workerUrl = new URL(workerPath, location.origin).toString();
    const registration = await navigator.serviceWorker.register(workerUrl, { scope: "/" });
    await new Promise((resolve, reject) => {
      if (registration.active?.state === "activated") return resolve();
      const worker = registration.installing ?? registration.waiting ?? registration.active;
      if (!worker) return reject(new Error("The synthetic root worker did not enter the install lifecycle."));
      const timeout = setTimeout(() => reject(new Error("The synthetic root worker did not activate.")), 15_000);
      worker.addEventListener("statechange", () => {
        if (worker.state === "activated") {
          clearTimeout(timeout);
          resolve();
        }
        if (worker.state === "redundant") {
          clearTimeout(timeout);
          reject(new Error("The synthetic root worker became redundant before activation."));
        }
      });
    });
    return {
      origin: location.origin,
      workerScope: registration.scope,
      workerScriptPath: new URL(registration.active?.scriptURL ?? workerUrl).pathname,
      workerState: registration.active?.state ?? null,
      priorRegistrationCount: priorRegistrations.length,
      databaseVersion: database.version,
      draftStoreExists: true,
      localSentinelSeeded: localStorage.getItem(localSentinelKey) === runId,
      cookieSentinelSeeded: document.cookie.includes(`${cookieSentinelName}=${runId}`),
    };
  }, { runId, localSentinelKey, cookieSentinelName, databaseName, draftSentinelKey, workerPath });
  await page.context().addCookies([{
    name: httpOnlyCookieSentinelName,
    value: runId,
    url: appOrigin,
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
    expires: Math.floor(Date.now() / 1000) + 3600,
  }]);
  const browserCookies = await page.context().cookies(appOrigin);
  const httpOnlyCookieSentinelSeeded = browserCookies.some((cookie) => cookie.name === httpOnlyCookieSentinelName
    && cookie.value === runId && cookie.httpOnly);
  const cookieSentinelVisibleAfterSeed = await page.evaluate(({ name, value }) => document.cookie.split(";")
    .map((part) => part.trim()).includes(`${name}=${value}`), { name: cookieSentinelName, value: runId });
  return { ...result, cookieSentinelVisibleAfterSeed, httpOnlyCookieSentinelSeeded };
}

async function inspectPage(page) {
  const result = await page.evaluate(async ({ runId, localSentinelKey, cookieSentinelName, databaseName, draftSentinelKey, expectedChunk }) => {
    const registrations = await navigator.serviceWorker.getRegistrations().catch(() => []);
    let indexedDbSentinelPresent = false;
    let databaseStillExists = false;
    const databases = typeof indexedDB.databases === "function" ? await indexedDB.databases() : [];
    const metadata = databases.find((database) => database.name === databaseName);
    if (metadata) {
      databaseStillExists = true;
      const database = await new Promise((resolve) => {
        const request = indexedDB.open(databaseName);
        request.onerror = () => resolve(null);
        request.onsuccess = () => resolve(request.result);
      });
      if (database?.objectStoreNames.contains("drafts")) {
        const record = await new Promise((resolve) => {
          const request = database.transaction("drafts", "readonly").objectStore("drafts").get(draftSentinelKey);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => resolve(null);
        });
        indexedDbSentinelPresent = record?.qaMarker === runId;
      }
      database?.close();
    }
    const scripts = Array.from(document.scripts, (script) => script.src).filter(Boolean);
    const bodyText = document.body?.innerText ?? "";
    return {
      url: location.href,
      title: document.title,
      staleWorkerBody: bodyText.includes("Stale root worker response"),
      viteRootMounted: Boolean(document.querySelector("#root")?.childNodes.length),
      expectedViteChunkLoaded: scripts.some((src) => new URL(src, location.href).pathname.endsWith(expectedChunk)),
      viteScripts: scripts.map((src) => new URL(src, location.href).pathname).filter((pathname) => pathname.includes("/_vite-poc/assets/")),
      nativeLandingReady: window.__foxiesDeckNativeLandingReady === true,
      reactInteractive: window.__foxiesDeckVitePocMilestones?.some(({ name }) => name === "react_interactive") === true,
      screenInteractive: window.__foxiesDeckVitePocMilestones?.some(({ name }) => name === "screen_interactive") === true,
      landingMilestones: window.__foxiesDeckVitePocMilestones ?? [],
      workerRegistrations: registrations.map((registration) => ({
        scope: registration.scope,
        scriptPath: registration.active?.scriptURL ? new URL(registration.active.scriptURL).pathname : null,
        state: registration.active?.state ?? registration.waiting?.state ?? registration.installing?.state ?? null,
      })),
      controlledByWorker: navigator.serviceWorker.controller !== null,
      controllerScriptPath: navigator.serviceWorker.controller?.scriptURL
        ? new URL(navigator.serviceWorker.controller.scriptURL).pathname
        : null,
      localSentinelPresent: localStorage.getItem(localSentinelKey) === runId,
      cookieSentinelPresent: document.cookie.split(";").some((part) => part.trim().startsWith(`${cookieSentinelName}=`)),
      databaseStillExists,
      indexedDbSentinelPresent,
      localStorageKeyCount: localStorage.length,
      localStorageKeyNames: Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index)).filter(Boolean),
      visibleTextLength: bodyText.length,
    };
  }, { runId, localSentinelKey, cookieSentinelName, databaseName, draftSentinelKey, expectedChunk });
  const browserCookies = await page.context().cookies(appOrigin);
  return {
    ...result,
    httpOnlyCookieSentinelPresent: browserCookies.some((cookie) => cookie.name === httpOnlyCookieSentinelName
      && cookie.value === runId && cookie.httpOnly),
  };
}

async function waitForInteractiveVitePage(report) {
  const deadline = Date.now() + timeoutMs;
  let lastState = "No post-preflight Vite page observed yet.";
  while (Date.now() < deadline) {
    let attached = null;
    try {
      attached = await connectToAppPage(Math.min(6_000, deadline - Date.now()));
      let readinessWaitError = null;
      const readinessDeadline = Date.now() + recoveryReadinessGraceMs;
      await attached.page.waitForFunction((chunkName) => {
        const milestones = window.__foxiesDeckVitePocMilestones ?? [];
        const hasExpectedBundle = Array.from(document.scripts, (script) => script.src)
          .some((src) => src && new URL(src, location.href).pathname.endsWith(chunkName));
        const reactInteractive = milestones.some(({ name }) => name === "react_interactive");
        const screenInteractive = milestones.some(({ name }) => name === "screen_interactive");
        return location.pathname.startsWith("/_vite-poc/")
          && !location.pathname.includes("__native_preflight__")
          && hasExpectedBundle
          && Boolean(document.querySelector("#root")?.childNodes.length)
          && reactInteractive
          && screenInteractive;
      }, expectedChunk, { timeout: Math.max(1, Math.min(recoveryReadinessGraceMs, readinessDeadline - Date.now())) })
        .catch((error) => { readinessWaitError = error instanceof Error ? error.message : String(error); });
      const observed = await inspectPage(attached.page).catch(() => null);
      const attempt = {
        url: attached.page.url(),
        targetId: attached.target?.id ?? null,
        observed: observed ? {
          title: observed.title,
          staleWorkerBody: observed.staleWorkerBody,
          viteRootMounted: observed.viteRootMounted,
          expectedViteChunkLoaded: observed.expectedViteChunkLoaded,
          reactInteractive: observed.reactInteractive,
          screenInteractive: observed.screenInteractive,
          workerRegistrations: observed.workerRegistrations,
          landingMilestones: observed.landingMilestones.map(({ name, documentElapsedMs, javascriptElapsedMs }) => ({
            name,
            documentElapsedMs,
            javascriptElapsedMs,
          })),
        } : null,
        readinessWaitError,
      };
      report.recoveryAttemptDiagnostics.push(attempt);
      if (observed?.viteRootMounted && observed.expectedViteChunkLoaded && observed.reactInteractive && observed.screenInteractive
        && !observed.staleWorkerBody) {
        report.recoveryTarget = {
          url: observed.url,
          title: observed.title,
          milestones: observed.landingMilestones,
          workerRegistrations: observed.workerRegistrations,
        };
        return { ...attached, observed };
      }
      lastState = JSON.stringify(attempt);
    } catch (error) {
      lastState = error instanceof Error ? error.message : String(error);
      report.recoveryAttemptDiagnostics.push({ error: lastState });
    }
    if (attached?.browser) await attached.browser.close().catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  report.recoveryTimeoutLastState = lastState;
  throw new Error(`Timed out waiting for the recovered interactive local Vite page: ${lastState}`);
}

async function cleanupTestData(page) {
  const result = await page.evaluate(async ({ runId, localSentinelKey, cookieSentinelName, databaseName, draftSentinelKey, workerPath }) => {
    let removedRootWorker = false;
    const registrations = await navigator.serviceWorker.getRegistrations().catch(() => []);
    for (const registration of registrations) {
      const scriptPath = registration.active?.scriptURL
        ? new URL(registration.active.scriptURL).pathname
        : registration.waiting?.scriptURL
          ? new URL(registration.waiting.scriptURL).pathname
          : registration.installing?.scriptURL
            ? new URL(registration.installing.scriptURL).pathname
            : null;
      if (scriptPath === workerPath) removedRootWorker = await registration.unregister() || removedRootWorker;
    }
    if (localStorage.getItem(localSentinelKey) === runId) localStorage.removeItem(localSentinelKey);
    if (document.cookie.split(";").map((part) => part.trim()).includes(`${cookieSentinelName}=${runId}`)) {
      document.cookie = `${cookieSentinelName}=; Path=/; Max-Age=0; Secure; SameSite=Lax`;
    }
    const databases = typeof indexedDB.databases === "function" ? await indexedDB.databases() : [];
    let indexedDbSentinelAbsent = true;
    if (databases.some((database) => database.name === databaseName)) {
      const database = await new Promise((resolve) => {
        const request = indexedDB.open(databaseName);
        request.onerror = () => resolve(null);
        request.onsuccess = () => resolve(request.result);
      });
      if (database?.objectStoreNames.contains("drafts")) {
        const existing = await new Promise((resolve, reject) => {
          const transaction = database.transaction("drafts", "readonly");
          const request = transaction.objectStore("drafts").get(draftSentinelKey);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        if (existing?.qaMarker === runId) {
          const transaction = database.transaction("drafts", "readwrite");
          const completed = new Promise((resolve, reject) => {
            transaction.oncomplete = resolve;
            transaction.onerror = () => reject(transaction.error);
            transaction.onabort = () => reject(transaction.error);
          });
          transaction.objectStore("drafts").delete(draftSentinelKey);
          await completed;
        } else if (existing !== undefined) {
          indexedDbSentinelAbsent = false;
        }
      }
      database?.close();
    }
    return {
      removedOnlySyntheticWorker: removedRootWorker,
      localSentinelAbsent: localStorage.getItem(localSentinelKey) === null,
      cookieSentinelAbsent: !document.cookie.split(";").some((part) => part.trim().startsWith(`${cookieSentinelName}=`)),
      indexedDbSentinelAbsent,
    };
  }, { runId, localSentinelKey, cookieSentinelName, databaseName, draftSentinelKey, workerPath });
  const existingCookies = await page.context().cookies(appOrigin);
  const httpOnlySentinel = existingCookies.find((cookie) => cookie.name === httpOnlyCookieSentinelName);
  if (httpOnlySentinel?.value === runId) {
    await page.context().clearCookies({
      name: httpOnlyCookieSentinelName,
      domain: httpOnlySentinel.domain,
      path: httpOnlySentinel.path,
    });
  }
  const remainingCookies = await page.context().cookies(appOrigin);
  return {
    ...result,
    httpOnlyCookieSentinelAbsent: !remainingCookies.some((cookie) => cookie.name === httpOnlyCookieSentinelName),
  };
}

async function main() {
  if (process.argv.includes("--test-snapshot-normalization")) {
    console.log(JSON.stringify({ guestSnapshotSemanticDiff: verifyGuestSnapshotSemanticDigest() }, null, 2));
    return;
  }
  if (process.argv.includes("--cookie-restart-probe")) {
    const jsCookieName = "fd_migration_js_cookie_restart_probe";
    const httpOnlyName = "fd_migration_http_cookie_restart_probe";
    let browser = null;
    let page = null;
    const readinessReport = { recoveryAttemptDiagnostics: [] };
    const result = {
      test: "android-webview-persistent-cookie-process-restart",
      packageName,
      jsCookiePresentBeforeRestart: false,
      httpOnlyCookiePresentBeforeRestart: false,
      jsCookiePersistentBeforeRestart: false,
      httpOnlyCookiePersistentBeforeRestart: false,
      jsCookiePresentAfterCdpDetach: false,
      httpOnlyCookiePresentAfterCdpDetach: false,
      jsCookiePresentAfterRestart: false,
      httpOnlyCookiePresentAfterRestart: false,
      cleanup: { attempted: false, jsCookieAbsent: false, httpOnlyCookieAbsent: false },
      errors: [],
    };
    const cleanupSentinels = async (targetPage, targetBrowser) => {
      if (targetPage) {
        await targetPage.evaluate(({ name, value }) => {
          if (document.cookie.split(";").map((part) => part.trim()).includes(`${name}=${value}`)) {
            document.cookie = `${name}=; Path=/; Max-Age=0; Secure; SameSite=Lax`;
          }
        }, { name: jsCookieName, value: runId }).catch(() => undefined);
        const existing = await targetPage.context().cookies(appOrigin).catch(() => []);
        const httpOnlySentinel = existing.find((cookie) => cookie.name === httpOnlyName && cookie.value === runId);
        if (httpOnlySentinel) {
          await targetPage.context().clearCookies({
            name: httpOnlyName,
            domain: httpOnlySentinel.domain,
            path: httpOnlySentinel.path,
          }).catch(() => undefined);
        }
        const remaining = await targetPage.context().cookies(appOrigin).catch(() => []);
        const jsAbsent = await targetPage.evaluate((name) => !document.cookie.split(";")
          .some((part) => part.trim().startsWith(`${name}=`)), jsCookieName).catch(() => false);
        result.cleanup = {
          attempted: true,
          jsCookieAbsent: jsAbsent,
          httpOnlyCookieAbsent: !remaining.some((cookie) => cookie.name === httpOnlyName),
        };
      }
      if (targetBrowser) await targetBrowser.close().catch(() => undefined);
    };
    try {
      if (!apkPath) throw new Error("Set FOXIESDECK_VITE_MIGRATION_UPGRADE_APK to the installed isolated QA APK.");
      expectedChunk ??= readExpectedViteChunkFromApk(path.resolve(apkPath));
      ({ browser, page } = await waitForInteractiveVitePage(readinessReport));
      const existingCookies = await page.context().cookies(appOrigin);
      if (existingCookies.some((cookie) => cookie.name === jsCookieName || cookie.name === httpOnlyName)) {
        throw new Error("Reserved cookie-restart probe cookie already exists; refusing to overwrite it.");
      }
      await page.evaluate(({ name, value }) => {
        document.cookie = `${name}=${value}; Path=/; Max-Age=3600; Secure; SameSite=Lax`;
      }, { name: jsCookieName, value: runId });
      await page.context().addCookies([{
        name: httpOnlyName,
        value: runId,
        url: appOrigin,
        httpOnly: true,
        secure: true,
        sameSite: "Lax",
        expires: Math.floor(Date.now() / 1000) + 3600,
      }]);
      const before = await page.context().cookies(appOrigin);
      result.jsCookiePresentBeforeRestart = await page.evaluate((name) => document.cookie.split(";")
        .some((part) => part.trim().startsWith(`${name}=`)), jsCookieName);
      result.httpOnlyCookiePresentBeforeRestart = before.some((cookie) => cookie.name === httpOnlyName
        && cookie.httpOnly);
      result.jsCookiePersistentBeforeRestart = before.some((cookie) => cookie.name === jsCookieName
        && cookie.expires > 0);
      result.httpOnlyCookiePersistentBeforeRestart = before.some((cookie) => cookie.name === httpOnlyName
        && cookie.expires > 0);
      result.beforeRestartFlushWaitMs = 5_000;
      await new Promise((resolve) => setTimeout(resolve, result.beforeRestartFlushWaitMs));
      const browserBeforeRestart = browser;
      await browserBeforeRestart.close().catch(() => undefined);
      browser = null;
      page = null;
      // Separate a CDP/Playwright detach side effect from actual WebView
      // process-restart persistence before force-stopping the isolated app.
      ({ browser, page } = await connectToAppPage());
      const afterCdpDetach = await page.context().cookies(appOrigin);
      result.jsCookiePresentAfterCdpDetach = await page.evaluate((name) => document.cookie.split(";")
        .some((part) => part.trim().startsWith(`${name}=`)), jsCookieName);
      result.httpOnlyCookiePresentAfterCdpDetach = afterCdpDetach.some((cookie) => cookie.name === httpOnlyName
        && cookie.httpOnly);
      await browser.close().catch(() => undefined);
      browser = null;
      page = null;
      result.processRestartMethod = "home-background-then-force-stop";
      result.backgroundWaitMs = 5_000;
      adb(["shell", "input", "keyevent", "KEYCODE_HOME"]);
      await new Promise((resolve) => setTimeout(resolve, result.backgroundWaitMs));
      adb(["shell", "am", "force-stop", packageName]);
      await new Promise((resolve) => setTimeout(resolve, 750));
      if (readPackagePid()) throw new Error("Isolated QA process did not exit after HOME and force-stop.");
      lastForwardedPid = null;
      adb(["shell", "am", "start", "-n", `${packageName}/.LauncherActivity`, "--ez", "vite-poc-enable-cdp", "true"]);
      const recovered = await waitForInteractiveVitePage(readinessReport);
      ({ browser, page } = recovered);
      result.recoveredLandingMilestones = recovered.observed.landingMilestones.map(({ name, documentElapsedMs }) => ({
        name,
        documentElapsedMs,
      }));
      const after = await page.context().cookies(appOrigin);
      result.jsCookiePresentAfterRestart = await page.evaluate((name) => document.cookie.split(";")
        .some((part) => part.trim().startsWith(`${name}=`)), jsCookieName);
      result.httpOnlyCookiePresentAfterRestart = after.some((cookie) => cookie.name === httpOnlyName
        && cookie.httpOnly);
    } catch (error) {
      result.errors.push(error instanceof Error ? error.message : String(error));
    } finally {
      if (!page || page.isClosed()) {
        try {
          const recovered = await waitForInteractiveVitePage(readinessReport);
          ({ browser, page } = recovered);
        } catch {
          // Preserve the probe error; cleanup will be reported as unavailable.
        }
      }
      await cleanupSentinels(page, browser);
      browser = null;
      page = null;
    }
    console.log(JSON.stringify(result, null, 2));
    if (result.errors.length
      || !result.jsCookiePresentBeforeRestart
      || !result.httpOnlyCookiePresentBeforeRestart
      || !result.jsCookiePersistentBeforeRestart
      || !result.httpOnlyCookiePersistentBeforeRestart
      || !result.jsCookiePresentAfterCdpDetach
      || !result.httpOnlyCookiePresentAfterCdpDetach
      || !result.jsCookiePresentAfterRestart
      || !result.httpOnlyCookiePresentAfterRestart
      || !result.cleanup.jsCookieAbsent
      || !result.cleanup.httpOnlyCookieAbsent) {
      throw new Error("Cookie restart probe did not complete cleanly; inspect the emitted synthetic-only report.");
    }
    return;
  }
  if (process.argv.includes("--cookie-probe")) {
    const { browser, page } = await connectToAppPage();
    const jsCookieName = "fd_migration_js_cookie_probe";
    const httpOnlyName = "fd_migration_http_cookie_probe";
    try {
      await page.context().addCookies([{
        name: httpOnlyName,
        value: runId,
        url: appOrigin,
        httpOnly: true,
        secure: true,
        sameSite: "Lax",
        expires: Math.floor(Date.now() / 1000) + 3600,
      }]);
      const jsCookieSet = await page.evaluate(({ name, value }) => {
        document.cookie = `${name}=${value}; Path=/; Max-Age=3600; Secure; SameSite=Lax`;
        return document.cookie.split(";").map((part) => part.trim()).includes(`${name}=${value}`);
      }, { name: jsCookieName, value: runId });
      const cookiesBeforeCleanup = await page.context().cookies(appOrigin);
      const result = {
        url: page.url(),
        jsCookieSet,
        jsCookieVisibleToDocument: await page.evaluate((name) => document.cookie.split(";")
          .some((part) => part.trim().startsWith(`${name}=`)), jsCookieName),
        httpOnlyCookieVisibleToCdp: cookiesBeforeCleanup.some((cookie) => cookie.name === httpOnlyName
          && cookie.value === runId && cookie.httpOnly),
      };
      await page.evaluate((name) => { document.cookie = `${name}=; Path=/; Max-Age=0; Secure; SameSite=Lax`; }, jsCookieName);
      await page.context().clearCookies({ name: httpOnlyName });
      const cookiesAfterCleanup = await page.context().cookies(appOrigin);
      result.jsCookieAbsentAfterCleanup = !await page.evaluate((name) => document.cookie.split(";")
        .some((part) => part.trim().startsWith(`${name}=`)), jsCookieName);
      result.httpOnlyCookieAbsentAfterCleanup = !cookiesAfterCleanup.some((cookie) => cookie.name === httpOnlyName);
      console.log(JSON.stringify(result, null, 2));
    } finally {
      await browser.close();
    }
    return;
  }
  if (process.argv.includes("--inspect-app")) {
    const { browser, page } = await connectToAppPage();
    try {
      const state = await page.evaluate(async () => ({
        url: location.href,
        title: document.title,
        bodyTextLength: document.body?.innerText?.length ?? 0,
        viteRootMounted: Boolean(document.querySelector("#root")?.childNodes.length),
        scriptPaths: Array.from(document.scripts, (script) => script.src).filter(Boolean)
          .map((src) => new URL(src, location.href).pathname),
        milestones: window.__foxiesDeckVitePocMilestones ?? [],
        serviceWorkerRegistrations: (await navigator.serviceWorker.getRegistrations()).map((registration) => ({
          scope: registration.scope,
          scriptPath: registration.active?.scriptURL ? new URL(registration.active.scriptURL).pathname : null,
        })),
        databaseNames: (typeof indexedDB.databases === "function" ? await indexedDB.databases() : [])
          .map((database) => database.name),
        localStorageKeyCount: localStorage.length,
      }));
      state.browserCookieMetadata = (await page.context().cookies(appOrigin)).map(({
        name, domain, path: cookiePath, httpOnly, secure, sameSite, expires,
      }) => ({
        name, domain, path: cookiePath, httpOnly, secure, sameSite, persistent: expires > 0,
      }));
      console.log(JSON.stringify(state, null, 2));
    } finally {
      await browser.close();
    }
    return;
  }
  if (process.argv.includes("--inspect-test-residue")) {
    const { browser, page } = await connectToAppPage();
    try {
      const residue = await page.evaluate(async ({ localSentinelKey, cookieSentinelName, databaseName, workerPath }) => {
        const registrations = await navigator.serviceWorker.getRegistrations().catch(() => []);
        const databaseMetadata = typeof indexedDB.databases === "function" ? await indexedDB.databases() : [];
        let syntheticDrafts = [];
        if (databaseMetadata.some((database) => database.name === databaseName)) {
          const database = await new Promise((resolve) => {
            const request = indexedDB.open(databaseName);
            request.onerror = () => resolve(null);
            request.onsuccess = () => resolve(request.result);
          });
          if (database?.objectStoreNames.contains("drafts")) {
            syntheticDrafts = await new Promise((resolve) => {
              const request = database.transaction("drafts", "readonly").objectStore("drafts").getAll();
              request.onsuccess = () => resolve(request.result.filter((record) => typeof record?.key === "string"
                && record.key.startsWith("__migration_sw_upgrade_qa__:")
                && typeof record.qaMarker === "string").map(({ key, qaMarker }) => ({ key, qaMarker })));
              request.onerror = () => resolve([]);
            });
          }
          database?.close();
        }
        const cookie = document.cookie.split(";").map((part) => part.trim())
          .find((part) => part.startsWith(`${cookieSentinelName}=`)) ?? null;
        const workerRegistrations = registrations.map((registration) => ({
          scope: registration.scope,
          scriptPath: [registration.active, registration.waiting, registration.installing]
            .find((worker) => worker?.scriptURL)?.scriptURL
            ? new URL([registration.active, registration.waiting, registration.installing]
              .find((worker) => worker?.scriptURL).scriptURL).pathname
            : null,
        }));
        return {
          url: location.href,
          title: document.title,
          viteRootMounted: Boolean(document.querySelector("#root")?.childNodes.length),
          rootServiceWorkerRegistrations: workerRegistrations.filter((registration) => registration.scope === `${location.origin}/`),
          syntheticLocalSentinel: localStorage.getItem(localSentinelKey),
          syntheticCookie: cookie,
          syntheticDrafts,
          offlineDatabaseStillPresent: databaseMetadata.some((database) => database.name === databaseName),
          localStorageKeyCount: localStorage.length,
        };
      }, { localSentinelKey, cookieSentinelName, databaseName, workerPath });
      const browserCookies = await page.context().cookies(appOrigin);
      residue.httpOnlyCookieSentinel = browserCookies.some((cookie) => cookie.name === httpOnlyCookieSentinelName)
        ? { name: httpOnlyCookieSentinelName, httpOnly: browserCookies.find((cookie) => cookie.name === httpOnlyCookieSentinelName).httpOnly }
        : null;
      console.log(JSON.stringify(residue, null, 2));
    } finally {
      await browser.close();
    }
    return;
  }
  if (process.argv.includes("--cleanup-probe")) {
    const { browser, page } = await connectToAppPage();
    try {
      const cleanup = await page.evaluate(async ({ localSentinelKey, cookieSentinelName, databaseName, workerPath }) => {
        const registrations = await navigator.serviceWorker.getRegistrations().catch(() => []);
        const removedWorkerCount = await Promise.all(registrations.filter((registration) => [
          registration.active,
          registration.waiting,
          registration.installing,
        ].some((worker) => worker?.scriptURL && new URL(worker.scriptURL).pathname === workerPath))
          .map((registration) => registration.unregister())).then((results) => results.filter(Boolean).length);
        const hadLocalSentinel = localStorage.getItem(localSentinelKey) !== null;
        localStorage.removeItem(localSentinelKey);
        document.cookie = `${cookieSentinelName}=; Path=/; Max-Age=0; Secure; SameSite=Lax`;
        let removedDraftCount = 0;
        const databaseMetadata = typeof indexedDB.databases === "function" ? await indexedDB.databases() : [];
        if (databaseMetadata.some((database) => database.name === databaseName)) {
          const database = await new Promise((resolve) => {
            const request = indexedDB.open(databaseName);
            request.onerror = () => resolve(null);
            request.onsuccess = () => resolve(request.result);
          });
          if (database?.objectStoreNames.contains("drafts")) {
            const store = database.transaction("drafts", "readonly").objectStore("drafts");
            const records = await new Promise((resolve) => {
              const request = store.getAll();
              request.onsuccess = () => resolve(request.result);
              request.onerror = () => resolve([]);
            });
            const qaKeys = records.filter((record) => typeof record?.key === "string"
              && record.key.startsWith("__migration_sw_upgrade_qa__:")
              && typeof record.qaMarker === "string").map((record) => record.key);
            if (qaKeys.length) {
              const transaction = database.transaction("drafts", "readwrite");
              const completed = new Promise((resolve, reject) => {
                transaction.oncomplete = resolve;
                transaction.onerror = () => reject(transaction.error);
                transaction.onabort = () => reject(transaction.error);
              });
              for (const key of qaKeys) transaction.objectStore("drafts").delete(key);
              await completed;
              removedDraftCount = qaKeys.length;
            }
          }
          database?.close();
        }
        const remaining = await navigator.serviceWorker.getRegistrations().catch(() => []);
        return {
          removedOnlySyntheticWorkerCount: removedWorkerCount,
          rootWorkerStillRegistered: remaining.some((registration) => registration.scope === `${location.origin}/`),
          removedSyntheticLocalSentinel: hadLocalSentinel,
          syntheticCookieAbsent: !document.cookie.split(";").some((part) => part.trim().startsWith(`${cookieSentinelName}=`)),
          removedSyntheticDraftCount: removedDraftCount,
          offlineDatabaseStillPresent: databaseMetadata.some((database) => database.name === databaseName),
        };
      }, { localSentinelKey, cookieSentinelName, databaseName, workerPath });
      await page.context().clearCookies({ name: httpOnlyCookieSentinelName });
      const cookiesAfterCleanup = await page.context().cookies(appOrigin);
      cleanup.httpOnlyCookieSentinelAbsent = !cookiesAfterCleanup.some((cookie) => cookie.name === httpOnlyCookieSentinelName);
      console.log(JSON.stringify({ cleanup, currentUrl: page.url() }, null, 2));
    } finally {
      await browser.close();
    }
    return;
  }
  if (process.argv.includes("--probe")) {
    const { browser, page } = await connectToAppPage();
    try {
      const result = await page.evaluate(async (workerPath) => {
        const response = await fetch(workerPath, { cache: "no-store" });
        return {
          url: location.href,
          workerResponseStatus: response.status,
          contentType: response.headers.get("content-type"),
          serviceWorkerAllowed: response.headers.get("service-worker-allowed"),
          responseText: (await response.text()).slice(0, 200),
          registrations: (await navigator.serviceWorker.getRegistrations()).map((registration) => ({
            scope: registration.scope,
            scriptPath: registration.active?.scriptURL ? new URL(registration.active.scriptURL).pathname : null,
          })),
        };
      }, workerPath);
      if (process.argv.includes("--register-probe")) {
        result.registrationProbe = await page.evaluate(async (scriptPath) => {
          try {
            const registration = await navigator.serviceWorker.register(scriptPath, { scope: "/" });
            await registration.update();
            return { succeeded: true, scope: registration.scope, activeState: registration.active?.state ?? null };
          } catch (error) {
            return { succeeded: false, error: error instanceof Error ? error.message : String(error) };
          } finally {
            const registrations = await navigator.serviceWorker.getRegistrations().catch(() => []);
            const workerUrl = new URL(scriptPath, location.origin).toString();
            await Promise.all(registrations.filter((candidate) => [candidate.active, candidate.waiting, candidate.installing]
              .some((worker) => worker?.scriptURL === workerUrl))
              .map((candidate) => candidate.unregister()));
          }
        }, workerPath);
      }
      console.log(JSON.stringify(result, null, 2));
    } finally {
      await browser.close();
    }
    return;
  }
  const expectedInstalledBefore = Number(process.env.FOXIESDECK_VITE_MIGRATION_EXPECTED_INSTALLED_VERSION ?? 15);
  const expectedInstalledAfter = Number(process.env.FOXIESDECK_VITE_MIGRATION_EXPECTED_UPGRADE_VERSION ?? 16);
  if (!Number.isSafeInteger(expectedInstalledBefore) || !Number.isSafeInteger(expectedInstalledAfter)) {
    throw new Error("Expected isolated Android version codes must be safe integers.");
  }
  if (expectedInstalledAfter <= expectedInstalledBefore) {
    throw new Error("The offline upgrade test requires a strictly higher versionCode than the installed APK.");
  }
  if (!apkPath) throw new Error("Set FOXIESDECK_VITE_MIGRATION_UPGRADE_APK to the already-built, isolated QA APK.");
  const apk = path.resolve(apkPath);
  await fs.access(apk);
  expectedChunk ??= readExpectedViteChunkFromApk(apk);
  const installedBefore = readPackageVersion();
  if (installedBefore.versionCode !== expectedInstalledBefore) {
    throw new Error(`Expected isolated versionCode ${expectedInstalledBefore}; found ${installedBefore.versionCode}.`);
  }

  const report = {
    test: "android-local-vite-root-service-worker-offline-upgrade",
    runId,
    serial,
    packageName,
    installedBefore,
    apk: { name: path.basename(apk), bytes: (await fs.stat(apk)).size, sha256: sha256(await fs.readFile(apk)) },
    expectedViteChunk: expectedChunk,
    recoveryReadinessGraceMs,
    prepared: false,
    staleRootWorkerReproduced: false,
    upgradeInstalled: false,
    offlineColdStart: null,
    recoveryAttemptDiagnostics: [],
    storagePreserved: null,
    legacyRootWorkerRetired: null,
    cleanup: null,
    errors: [],
  };
  const networkBefore = {
    airplaneMode: adb(["shell", "settings", "get", "global", "airplane_mode_on"]),
    wifi: adb(["shell", "settings", "get", "global", "wifi_on"]),
    mobileData: adb(["shell", "settings", "get", "global", "mobile_data"]),
    ...readPackageNetworkIsolation(),
  };
  report.networkBefore = networkBefore;
  let networkChanged = false;
  let originalStorage = null;
  let browser = null;
  let page = null;
  let cleanupDone = false;

  try {
    // The test-only fake root-worker asset is served only when this explicitly
    // isolated debug APK is launched with CDP diagnostics enabled. CDP being
    // reachable from an earlier process does not set this per-launch flag.
    adb(["shell", "am", "force-stop", packageName]);
    adb([
      "shell", "am", "start", "-n", `${packageName}/.LauncherActivity`,
      "--ez", "vite-poc-enable-cdp", "true",
    ]);
    ({ browser, page } = await connectToAppPage());
    const before = await snapshotStorage(page);
    originalStorage = {
      localEntryDigests: Object.fromEntries(Object.entries(before.localEntries).map(([key, value]) => [key, sha256(String(value))])),
      localEntrySemanticDigests: Object.fromEntries(Object.entries(before.localEntries)
        .map(([key, value]) => [key, localEntrySemanticDigest(key, value)])),
      localKeyNames: Object.keys(before.localEntries).sort(),
      cookieDigests: before.cookies.map(sha256).sort(),
      browserCookies: before.browserCookies.map((cookie) => ({
        identity: cookieIdentity(cookie),
        valueDigest: cookie.valueDigest,
      })),
      indexedDb: before.indexedDb.map((database) => ({
        name: database.name,
        version: database.version,
        stores: Object.fromEntries(Object.entries(database.stores).map(([store, values]) => [store, {
          count: Array.isArray(values) ? values.length : null,
          keyDigest: sha256(JSON.stringify(Array.isArray(values) ? values.map((value) => value?.key ?? value?.id ?? null) : [])),
          valueDigest: sha256(JSON.stringify(Array.isArray(values) ? values : [])),
        }])),
      })),
    };
    report.preUpgradeStorageCounts = {
      localStorageKeys: before.localEntries ? Object.keys(before.localEntries).length : 0,
      cookies: before.cookies.length,
      browserCookies: before.browserCookies.length,
      httpOnlyCookies: before.browserCookies.filter((cookie) => cookie.httpOnly).length,
      databases: originalStorage.indexedDb.length,
      offlineDatabasePresent: originalStorage.indexedDb.some((database) => database.name === databaseName),
    };
    report.preUpgradeBrowserCookieMetadata = before.browserCookies.map(({ name, domain, path: cookiePath, httpOnly, secure, sameSite, persistent }) => ({
      name, domain, path: cookiePath, httpOnly, secure, sameSite, persistent,
    }));

    const seedResult = await seedQaStorageAndRootWorker(page);
    report.prepared = true;
    report.seededTestData = seedResult;
    report.syntheticWorkerScope = seedResult.workerScope;
    await page.goto(`${appOrigin}${appPath}?migration-sw-stale=${runId}`, {
      waitUntil: "domcontentloaded",
      timeout: 20_000,
    });
    report.staleWorkerBeforeUpgrade = await page.evaluate(({ cookieSentinelName, runId }) => ({
      title: document.title,
      bodyMarker: document.body?.innerText.includes("Stale root worker response") ?? false,
      controllerScriptPath: navigator.serviceWorker.controller?.scriptURL
        ? new URL(navigator.serviceWorker.controller.scriptURL).pathname
        : null,
      visibleCookieSentinelPresent: document.cookie.split(";").some((part) => part.trim()
        .startsWith(`${cookieSentinelName}=${runId}`)),
    }), { cookieSentinelName, runId });
    const preUpgradeBrowserCookies = await page.context().cookies(appOrigin);
    report.staleWorkerBeforeUpgrade.httpOnlyCookieSentinelPresent = preUpgradeBrowserCookies.some((cookie) => (
      cookie.name === httpOnlyCookieSentinelName && cookie.value === runId && cookie.httpOnly
    ));
    report.staleRootWorkerReproduced = report.staleWorkerBeforeUpgrade.bodyMarker
      && report.staleWorkerBeforeUpgrade.controllerScriptPath === workerPath;
    report.preUpgradeStaleNavigationObserved = report.staleWorkerBeforeUpgrade.bodyMarker;
    report.preUpgradeBackgroundWaitMs = 1_000;
    adb(["shell", "input", "keyevent", "KEYCODE_HOME"]);
    await new Promise((resolve) => setTimeout(resolve, report.preUpgradeBackgroundWaitMs));
    let topResumedActivity = adb(["shell", "dumpsys", "activity", "activities"])
      .split(/\r?\n/u)
      .map((line) => line.trim())
      .find((line) => /(?:topResumedActivity=|ResumedActivity:)/u.test(line)) ?? null;
    if (topResumedActivity?.includes(packageName)) {
      // Some emulator launcher states do not process the injected HOME key.
      // Explicitly bring the system Home activity forward and verify that the
      // app actually receives onPause before its WebView process is stopped.
      adb(["shell", "am", "start", "-a", "android.intent.action.MAIN", "-c", "android.intent.category.HOME"]);
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      topResumedActivity = adb(["shell", "dumpsys", "activity", "activities"])
        .split(/\r?\n/u)
        .map((line) => line.trim())
        .find((line) => /(?:topResumedActivity=|ResumedActivity:)/u.test(line)) ?? null;
    }
    report.preUpgradeTopResumedActivity = topResumedActivity;
    report.preUpgradeAppWasBackgrounded = !topResumedActivity?.includes(packageName);
    if (!report.preUpgradeAppWasBackgrounded) {
      throw new Error(`Could not background the isolated app before force-stop; top resumed activity: ${topResumedActivity ?? "unknown"}`);
    }
    const previousBrowser = browser;
    browser = null;
    page = null;
    adb(["shell", "am", "force-stop", packageName]);
    // Disconnect CDP only after Android has backgrounded and stopped the app.
    // Closing a Playwright CDP browser while its WebView is still active can
    // discard cookie state in the test harness and create a false upgrade loss.
    if (previousBrowser) await previousBrowser.close().catch(() => undefined);
    lastForwardedPid = null;
    const installResult = adb(["install", "-r", apk]);
    report.installResult = installResult;
    report.installedAfterUpgrade = readPackageVersion();
    if (report.installedAfterUpgrade.versionCode !== expectedInstalledAfter) {
      throw new Error(`Expected upgraded isolated versionCode ${expectedInstalledAfter}; found ${report.installedAfterUpgrade.versionCode}.`);
    }
    report.upgradeInstalled = true;

    networkChanged = true;
    // Isolate only this synthetic QA package. Global Wi-Fi/mobile toggles on
    // the emulator are asynchronous and can report stale settings while the
    // network remains connected; chain3 gives us an explicit per-package deny.
    adb(["shell", "cmd", "connectivity", "set-chain3-enabled", "true"]);
    adb(["shell", "cmd", "connectivity", "set-package-networking-enabled", "false", packageName]);
    report.networkDuringTest = {
      airplaneMode: adb(["shell", "settings", "get", "global", "airplane_mode_on"]),
      wifi: adb(["shell", "settings", "get", "global", "wifi_on"]),
      mobileData: adb(["shell", "settings", "get", "global", "mobile_data"]),
      ...readPackageNetworkIsolation(),
    };
    if (report.networkDuringTest.airplaneMode !== networkBefore.airplaneMode
      || report.networkDuringTest.wifi !== networkBefore.wifi
      || report.networkDuringTest.mobileData !== networkBefore.mobileData
      || report.networkDuringTest.firewallChain3 !== "enabled"
      || report.networkDuringTest.packageNetworking !== "deny") {
      throw new Error(`Could not isolate only the QA package from networking: ${JSON.stringify(report.networkDuringTest)}`);
    }

    adb([
      "shell", "am", "start", "-n", `${packageName}/.LauncherActivity`,
      "--ez", "vite-poc-enable-cdp", "true",
      "--ez", "vite-poc-force-service-worker-preflight", "true",
    ]);
    ({ browser, page, observed: report.offlineColdStart } = await waitForInteractiveVitePage(report));
    const observed = report.offlineColdStart;
    const storageAfterUpgrade = await snapshotStorage(page);
    const afterLocalEntryDigests = Object.fromEntries(Object.entries(storageAfterUpgrade.localEntries)
      .map(([key, value]) => [key, sha256(String(value))]));
    const afterLocalEntrySemanticDigests = Object.fromEntries(Object.entries(storageAfterUpgrade.localEntries)
      .map(([key, value]) => [key, localEntrySemanticDigest(key, value)]));
    const afterBrowserCookies = new Map(storageAfterUpgrade.browserCookies.map((cookie) => [cookieIdentity(cookie), cookie.valueDigest]));
    const afterLocalKeyNames = Object.keys(storageAfterUpgrade.localEntries).sort();
    const beforeLocalKeyNames = originalStorage.localKeyNames;
    const localStorageChangedKeys = beforeLocalKeyNames.filter((key) => (
      afterLocalEntryDigests[key] !== undefined
      && afterLocalEntryDigests[key] !== originalStorage.localEntryDigests[key]
    ));
    const localStorageSemanticallyChangedKeys = beforeLocalKeyNames.filter((key) => (
      afterLocalEntrySemanticDigests[key] !== undefined
      && afterLocalEntrySemanticDigests[key] !== originalStorage.localEntrySemanticDigests[key]
    ));
    const localStorageRemovedKeys = beforeLocalKeyNames.filter((key) => !(key in storageAfterUpgrade.localEntries));
    const localStorageAddedKeys = afterLocalKeyNames.filter((key) => !beforeLocalKeyNames.includes(key));
    const existingIndexedDbPreserved = existingIndexedDbRowsPreserved(
      before.indexedDb,
      storageAfterUpgrade.indexedDb,
      runId,
      draftSentinelKey,
    );
    report.storagePreserved = {
      syntheticLocalStorage: observed.localSentinelPresent,
      syntheticCookie: observed.cookieSentinelPresent,
      syntheticHttpOnlyCookie: observed.httpOnlyCookieSentinelPresent,
      offlineDatabase: observed.databaseStillExists,
      syntheticIndexedDbDraft: observed.indexedDbSentinelPresent,
      preUpgradeLocalKeysStillPresent: localStorageRemovedKeys.length === 0,
      preUpgradeLocalEntriesUnchanged: originalStorage.localKeyNames.every((key) => (
        afterLocalEntryDigests[key] === originalStorage.localEntryDigests[key]
      )),
      preUpgradeLocalDataPreserved: localStorageRemovedKeys.length === 0 && localStorageSemanticallyChangedKeys.length === 0,
      timestampOnlyGuestSnapshotUpdate: localStorageChangedKeys.includes(guestSnapshotStorageKey)
        && !localStorageSemanticallyChangedKeys.includes(guestSnapshotStorageKey),
      localStorageKeyDiff: {
        removed: localStorageRemovedKeys,
        changed: localStorageChangedKeys,
        semanticallyChanged: localStorageSemanticallyChangedKeys,
        added: localStorageAddedKeys,
      },
      preUpgradeCookiesUnchanged: originalStorage.cookieDigests.every((digest) => storageAfterUpgrade.cookies
        .filter((cookie) => !cookie.startsWith(`${cookieSentinelName}=`))
        .map(sha256)
        .includes(digest)),
      preUpgradeBrowserCookiesUnchanged: originalStorage.browserCookies.every((cookie) => (
        afterBrowserCookies.get(cookie.identity) === cookie.valueDigest
      )),
      postUpgradeBrowserCookieMetadata: storageAfterUpgrade.browserCookies.map(({ name, domain, path: cookiePath, httpOnly, secure, sameSite, persistent }) => ({
        name, domain, path: cookiePath, httpOnly, secure, sameSite, persistent,
      })),
      preUpgradeIndexedDbRowsPreserved: existingIndexedDbPreserved,
      indexedDbStoreDiffs: summarizeIndexedDbChanges(before.indexedDb, storageAfterUpgrade.indexedDb),
    };
    report.legacyRootWorkerRetired = !observed.workerRegistrations.some((registration) => registration.scope === `${appOrigin}/`);
    report.offlineColdStart.appBundleAndReactRootPresent = observed.expectedViteChunkLoaded && observed.viteRootMounted;
    report.offlineColdStart.didNotRenderStaleWorker = !observed.staleWorkerBody;

    const cleanupResult = await cleanupTestData(page);
    cleanupDone = true;
    report.cleanup = cleanupResult;
    const afterCleanup = await inspectPage(page).catch(() => null);
    report.postCleanupPage = afterCleanup;
  } catch (error) {
    report.errors.push(error instanceof Error ? error.message : String(error));
  } finally {
    if ((page || report.prepared) && !cleanupDone) {
      try {
        if (!page || page.isClosed()) {
          browser = null;
          page = null;
          ({ browser, page } = await connectToAppPage(15_000));
        }
        report.cleanup = await cleanupTestData(page);
        cleanupDone = true;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        report.cleanup = { error: message };
        report.errors.push(`Synthetic QA cleanup failed: ${message}`);
      }
    }
    if (browser) {
      await browser.close().catch(() => undefined);
    }
    if (networkChanged) {
      try {
        adb([
          "shell", "cmd", "connectivity", "set-package-networking-enabled",
          networkBefore.packageNetworking === "deny" ? "false" : "true", packageName,
        ]);
        adb([
          "shell", "cmd", "connectivity", "set-chain3-enabled",
          networkBefore.firewallChain3 === "enabled" ? "true" : "false",
        ]);
        report.networkRestored = {
          airplaneMode: adb(["shell", "settings", "get", "global", "airplane_mode_on"]),
          wifi: adb(["shell", "settings", "get", "global", "wifi_on"]),
          mobileData: adb(["shell", "settings", "get", "global", "mobile_data"]),
          ...readPackageNetworkIsolation(),
        };
      } catch (error) {
        report.errors.push(`Network restoration error: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }

  const supportDir = "D:\\FoxiesDeckMigrationSupport\\artifacts";
  await fs.mkdir(supportDir, { recursive: true });
  const outputPath = path.join(supportDir, `android-vite-sw-upgrade-${new Date().toISOString().replaceAll(":", "-")}.json`);
  await fs.writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(JSON.stringify({ outputPath, report }, null, 2));
  const passed = report.staleRootWorkerReproduced === true
    && report.upgradeInstalled
    && report.seededTestData?.localSentinelSeeded === true
    && report.seededTestData?.cookieSentinelVisibleAfterSeed === true
    && report.seededTestData?.httpOnlyCookieSentinelSeeded === true
    && report.offlineColdStart?.didNotRenderStaleWorker === true
    && report.offlineColdStart?.appBundleAndReactRootPresent === true
    && report.storagePreserved?.syntheticLocalStorage === true
    && report.storagePreserved?.syntheticCookie === true
    && report.storagePreserved?.syntheticHttpOnlyCookie === true
    && report.storagePreserved?.offlineDatabase === true
    && report.storagePreserved?.syntheticIndexedDbDraft === true
    && report.storagePreserved?.preUpgradeLocalDataPreserved === true
    && report.storagePreserved?.preUpgradeBrowserCookiesUnchanged === true
    && report.storagePreserved?.preUpgradeIndexedDbRowsPreserved === true
    && report.legacyRootWorkerRetired === true
    && report.cleanup?.localSentinelAbsent === true
    && report.cleanup?.cookieSentinelAbsent === true
    && report.cleanup?.indexedDbSentinelAbsent === true
    && report.cleanup?.httpOnlyCookieSentinelAbsent === true
    && report.networkRestored?.airplaneMode === networkBefore.airplaneMode
    && report.networkRestored?.wifi === networkBefore.wifi
    && report.networkRestored?.mobileData === networkBefore.mobileData
    && report.networkRestored?.firewallChain3 === networkBefore.firewallChain3
    && report.networkRestored?.packageNetworking === networkBefore.packageNetworking;
  process.exitCode = passed ? 0 : 1;
}

await main();
