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
