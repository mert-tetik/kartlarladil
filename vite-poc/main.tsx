import { captureNativeBridgeChannels } from "@/lib/native-bridge-channels";
import { Profiler, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { DEFAULT_LOCALE, LOCALE_STORAGE_KEY, normalizeLocale } from "@/i18n/config";
import { installNativeCapabilityBridge } from "@/lib/native-capability-bridge";
import "./fonts.css";
import "@/app/globals.css";
import { recordVitePocReactProfile, reportDocumentReadyMilestone, reportPocMilestone } from "./readiness-probe";
import { hasPersistedSupabaseAuth } from "./auth-session-storage";
import { RouterProvider } from "react-router";
import { createVitePocRouter } from "./router";
import { installVersionedMobileFetch } from "./compat/versioned-fetch";
import { retireLegacyServiceWorkers } from "./compat/legacy-service-worker";
import { activateViteOfflineRuntime } from "@/lib/vite-offline-runtime";

const nativeBridgeIsolationReady = captureNativeBridgeChannels();
activateViteOfflineRuntime();
if (!nativeBridgeIsolationReady) {
  const startupError = document.createElement("main");
  startupError.setAttribute("role", "alert");
  startupError.style.cssText = "min-height:100dvh;display:grid;place-content:center;padding:24px;background:#090909;color:#fff;font:16px system-ui,sans-serif;text-align:center";
  startupError.textContent = "FoxiesDeck could not safely start. Please close and reopen the app.";
  document.getElementById("root")?.replaceChildren(startupError);
  throw new Error("Native bridge globals could not be isolated from child frames.");
}
installNativeCapabilityBridge();
reportPocMilestone("bundle_entry");
reportDocumentReadyMilestone();
installVersionedMobileFetch();
void retireLegacyServiceWorkers(undefined, new URL("/_vite-poc/", window.location.origin).toString());

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("FoxiesDeck Vite root element is missing.");

const savedLocale = window.localStorage.getItem(LOCALE_STORAGE_KEY);
const initialLocale = savedLocale ? normalizeLocale(savedLocale) : DEFAULT_LOCALE;
const hasStoredSupabaseAuth = hasPersistedSupabaseAuth();
reportPocMilestone(hasStoredSupabaseAuth ? "auth_storage_present" : "auth_storage_absent");
document.documentElement.lang = initialLocale;
document.documentElement.dir = initialLocale === "ar" ? "rtl" : "ltr";
const router = createVitePocRouter({
  locale: initialLocale,
  onboardingCountryCode: null,
  initialTheme: "default",
  initialSessionReady: !hasStoredSupabaseAuth,
});

createRoot(rootElement).render(
  <StrictMode>
    <Profiler id="VitePocReactRouter" onRender={recordVitePocReactProfile}>
      <RouterProvider router={router} />
    </Profiler>
  </StrictMode>,
);
