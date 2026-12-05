import { Profiler, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { DEFAULT_LOCALE, LOCALE_STORAGE_KEY, normalizeLocale } from "@/i18n/config";
import "virtual:foxiesdeck-next-fonts.css";
import "@/app/globals.css";
import { VitePocLanding } from "./landing";
import { recordVitePocReactProfile, reportPocMilestone, VitePocReadinessProbe } from "./readiness-probe";
import { hasPersistedSupabaseAuth } from "./auth-session-storage";
import { VitePocAppShell } from "./shell";

reportPocMilestone("bundle_entry");

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("FoxiesDeck Vite root element is missing.");

const savedLocale = window.localStorage.getItem(LOCALE_STORAGE_KEY);
const initialLocale = savedLocale ? normalizeLocale(savedLocale) : DEFAULT_LOCALE;
const hasStoredSupabaseAuth = hasPersistedSupabaseAuth();
reportPocMilestone(hasStoredSupabaseAuth ? "auth_storage_present" : "auth_storage_absent");
document.documentElement.lang = initialLocale;
document.documentElement.dir = initialLocale === "ar" ? "rtl" : "ltr";

createRoot(rootElement).render(
  <StrictMode>
    <Profiler id="VitePocAppShell" onRender={recordVitePocReactProfile}>
      <VitePocAppShell
        locale={initialLocale}
        onboardingCountryCode={null}
        initialTheme="default"
        initialSessionReady={!hasStoredSupabaseAuth}
      >
        <>
          <Profiler id="VitePocLanding" onRender={recordVitePocReactProfile}>
            <VitePocLanding />
          </Profiler>
          <VitePocReadinessProbe />
        </>
      </VitePocAppShell>
    </Profiler>
  </StrictMode>,
);
