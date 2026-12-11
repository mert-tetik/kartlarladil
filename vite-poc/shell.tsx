import { Profiler, type ReactNode } from "react";
import { BodyScrollLock } from "@/components/body-scroll-lock";
import { AppMessageProvider } from "@/components/app-message-provider";
import { GlobalTapVibration } from "@/components/global-tap-vibration";
import { MobileBackNavigation } from "@/components/mobile-back-navigation";
import { MobileViewportController } from "@/components/mobile-viewport-controller";
import { RouteTransitionProvider } from "@/components/route-transition-provider";
import { ThemeProvider } from "@/components/theme-provider";
import { AuthSessionProvider } from "@/features/auth/auth-client";
import { MobileAuthGateway } from "@/features/auth/components/mobile-auth-gateway";
import { NativeGoogleAuthCallback } from "@/features/auth/components/native-google-auth-callback";
import { OfflineRouteOverlay } from "@/app/offline/offline-route-overlay";
import { SubscriptionProvider } from "@/features/subscriptions/subscription-client";
import { LocaleProvider } from "@/i18n/locale-provider";
import { AnalyticsSessionTracker } from "@/components/analytics-session-tracker";
import { TwaAnalyticsProvider } from "@/components/twa-analytics-provider";
import type { LocaleCode } from "@/types/domain";
import { recordVitePocReactProfile, VitePocReadinessProbe } from "./readiness-probe";
import { ClientUpdateRequiredGate } from "./client-update-required-gate";

export function VitePocAppShell({
  children,
  locale,
  onboardingCountryCode,
  initialTheme,
  initialSessionReady,
  showAuthGateway = true,
}: {
  children: ReactNode;
  locale: LocaleCode;
  onboardingCountryCode: string | null;
  initialTheme: string;
  initialSessionReady: boolean;
  showAuthGateway?: boolean;
}) {
  return (
    <LocaleProvider initialLocale={locale}>
      <ClientUpdateRequiredGate />
      <AppMessageProvider>
        <BodyScrollLock />
        <MobileBackNavigation />
        <MobileViewportController />
        <GlobalTapVibration />
        <TwaAnalyticsProvider>
          <Profiler id="AuthSessionProvider.subtree" onRender={recordVitePocReactProfile}>
            <AuthSessionProvider user={null} initialSessionReady={initialSessionReady}>
              <AnalyticsSessionTracker />
              <Profiler id="SubscriptionProvider.subtree" onRender={recordVitePocReactProfile}>
                <SubscriptionProvider>
                  <Profiler id="ThemeProvider.subtree" onRender={recordVitePocReactProfile}>
                    <ThemeProvider initialTheme={initialTheme}>
                      <Profiler id="RouteTransitionProvider.subtree" onRender={recordVitePocReactProfile}>
                        <RouteTransitionProvider>
                          <Profiler id="MobileAuthGateway" onRender={recordVitePocReactProfile}>
                            {showAuthGateway ? <MobileAuthGateway countryCode={onboardingCountryCode} /> : null}
                          </Profiler>
                          <NativeGoogleAuthCallback />
                          <OfflineRouteOverlay />
                          <VitePocReadinessProbe />
                          {children}
                        </RouteTransitionProvider>
                      </Profiler>
                    </ThemeProvider>
                  </Profiler>
                </SubscriptionProvider>
              </Profiler>
            </AuthSessionProvider>
          </Profiler>
        </TwaAnalyticsProvider>
      </AppMessageProvider>
    </LocaleProvider>
  );
}
