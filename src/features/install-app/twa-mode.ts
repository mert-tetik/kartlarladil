import { getNativeBillingChannel } from "@/lib/native-bridge-channels";

const DEFAULT_TWA_PACKAGE_NAME = "com.LigidTools.Glidecore";
export const TWA_PACKAGE_NAME =
  (typeof process !== "undefined" && process.env?.NEXT_PUBLIC_TWA_PACKAGE_NAME) ||
  DEFAULT_TWA_PACKAGE_NAME;
export const TWA_PLAY_STORE_URL =
  `https://play.google.com/store/apps/details?id=${encodeURIComponent(TWA_PACKAGE_NAME)}`;

// Keep the old package prefix so existing installs keep working after the
// package rename. New installs use the configured/current package name.
const TWA_REFERRER_PREFIXES = [
  `android-app://${TWA_PACKAGE_NAME}`,
  "android-app://com.foxiesdeck",
];

const TWA_MODE_KEY = "foxiesdeck:twa-mode";

function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof document !== "undefined";
}

function readTwaFlagFromSession(): boolean | null {
  if (!isBrowser()) return null;
  const value = window.sessionStorage.getItem(TWA_MODE_KEY);
  if (value === "true") return true;
  if (value === "false") return false;
  return null;
}

function detectTwaFromEnvironment(): boolean {
  if (!isBrowser()) return false;

  const referrer = document.referrer || "";
  const isFromAndroidApp = TWA_REFERRER_PREFIXES.some((prefix) =>
    referrer.startsWith(prefix)
  );

  const params = new URLSearchParams(window.location.search);
  const hasApkOverride = params.has("apk") || params.has("twa");

  // Play Store TWA exposes the Digital Goods API even when the address bar is
  // still visible because of a temporary assetlinks failure. Use it as an extra
  // signal so the Google Play Billing UI is shown in the right context.
  const hasDigitalGoodsApi =
    typeof window !== "undefined" &&
    "getDigitalGoodsService" in window &&
    typeof (window as Window & { getDigitalGoodsService?: unknown })
      .getDigitalGoodsService === "function";

  // The Android wrapper uses a native Google Play Billing bridge instead of
  // the browser Digital Goods API. Treat that bridge as an installed-app
  // signal so purchase buttons use the native billing flow rather than the
  // Play Store app-download fallback.
  const hasNativeBillingBridge =
    typeof window !== "undefined" &&
    ((typeof window.FoxiesDeckNativeBilling === "object" &&
      window.FoxiesDeckNativeBilling !== null) ||
      typeof getNativeBillingChannel()?.postMessage === "function");

  return isFromAndroidApp || hasApkOverride || hasDigitalGoodsApi || hasNativeBillingBridge;
}

let storeValue = false;
let storeInitialized = false;
const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((cb) => cb());
}

/**
 * Subscribe to TWA mode changes. Used by `useTwaMode`.
 */
export function subscribeTwaMode(callback: () => void): () => void {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

/**
 * Snapshot of the current TWA mode. Used by `useTwaMode`.
 */
export function getTwaModeSnapshot(): boolean {
  return storeValue;
}

/**
 * Initialize the TWA mode store. Should be called once after the client
 * hydrates. It detects the TWA environment and notifies subscribers.
 */
export function initTwaModeStore(): void {
  if (!isBrowser()) return;
  const detected = detectTwaFromEnvironment();
  if (storeInitialized && detected === storeValue) return;

  storeInitialized = true;
  if (detected !== storeValue) {
    storeValue = detected;
    window.sessionStorage.setItem(TWA_MODE_KEY, String(detected));
    notifyListeners();
  }
}

/**
 * Returns true if the page is running inside the FoxiesDeck TWA/APK.
 *
 * Detection is based on the Android app referrer (`android-app://<package>`),
 * manual URL overrides (`?twa` / `?apk`), or the presence of the Digital Goods
 * API. The result is cached in sessionStorage so it survives
 * same-origin page transitions.
 *
 * Note: this is client-side only; server-side renders always return false.
 */
export function getTwaMode(): boolean {
  if (!isBrowser()) return false;

  const cached = readTwaFlagFromSession();
  if (cached === true) return true;

  const detected = detectTwaFromEnvironment();
  if (detected || cached === null) {
    window.sessionStorage.setItem(TWA_MODE_KEY, String(detected));
  }
  return detected;
}

/**
 * Explicitly override the TWA flag for the current session.
 * Useful for testing or for forcing a specific UI branch.
 */
export function setTwaMode(value: boolean): void {
  if (!isBrowser()) return;
  window.sessionStorage.setItem(TWA_MODE_KEY, String(value));
}

const MOBILE_TEST_PARAM = "mobile-test";

/**
 * Returns true when the `?mobile-test` URL parameter is present.
 * This forces the mobile auth/app-choice screens to appear even when the
 * page is not running inside an installed app surface, so the mobile login
 * and "continue with web / download app" flows can be tested.
 */
export function isMobileTestMode(): boolean {
  if (!isBrowser()) return false;
  const params = new URLSearchParams(window.location.search);
  return params.has(MOBILE_TEST_PARAM);
}

/**
 * Returns true when `?mobile-test=ios` is present. This forces the iPhone
 * app-choice screen so it can be reviewed from any device or desktop browser.
 */
export function isIosMobileTestMode(): boolean {
  if (!isBrowser()) return false;
  const params = new URLSearchParams(window.location.search);
  return params.get(MOBILE_TEST_PARAM) === "ios";
}

/**
 * Returns true if the page is running as a standalone PWA (installed from
 * browser). This is separate from the TWA/APK detection.
 */
export function isPwaStandalone(): boolean {
  if (!isBrowser()) return false;

  const displayMode = window.matchMedia("(display-mode: standalone)").matches;
  const iosStandalone =
    "standalone" in window.navigator &&
    Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);

  return displayMode || iosStandalone;
}

/**
 * Returns true if the page is running inside any installed app surface:
 * either the TWA/APK or a browser-installed PWA.
 */
export function isInstalledApp(): boolean {
  return getTwaMode() || isPwaStandalone();
}
