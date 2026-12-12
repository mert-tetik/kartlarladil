import { Profiler, type ReactNode } from "react";
import { BodyScrollLock } from "@/components/body-scroll-lock";
import { AppMessageProvider } from "@/components/app-message-provider";
import { GlobalTapVibration } from "@/components/global-tap-vibration";
import { MobileBackNavigation } from "@/components/mobile-back-navigation";
import { MobileViewportController } from "@/components/mobile-viewport-controller";
import { RouteTransitionProvider } from "@/components/route-transition-provider";
import { ThemeProvider } from "@/components/theme-provider";
import { AuthSessionProvider, useAuthSession } from "@/features/auth/auth-client";
import { MobileAuthGateway } from "@/features/auth/components/mobile-auth-gateway";
import { NativeGoogleAuthCallback } from "@/features/auth/components/native-google-auth-callback";
import { navigateWithinPoc } from "./compat/http";
import { AuthSessionSurface } from "./auth-session-surface";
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
      <BodyScrollLock />
      <MobileBackNavigation />
      <MobileViewportController />
      <GlobalTapVibration />
      <TwaAnalyticsProvider>
        <Profiler id="AuthSessionProvider.subtree" onRender={recordVitePocReactProfile}>
          <AuthSessionProvider user={null} initialSessionReady={initialSessionReady}>
            <AnalyticsSessionTracker />
            <NativeGoogleAuthCallback navigateWithinApp={navigateWithinPoc} />
            <VitePocReadinessProbe />
            <SessionScopedAppShell
              initialTheme={initialTheme}
              onboardingCountryCode={onboardingCountryCode}
              showAuthGateway={showAuthGateway}
            >
              {children}
            </SessionScopedAppShell>
          </AuthSessionProvider>
        </Profiler>
      </TwaAnalyticsProvider>
    </LocaleProvider>
  );
}

function SessionScopedAppShell({
  children,
  initialTheme,
  onboardingCountryCode,
  showAuthGateway,
}: {
  children: ReactNode;
  initialTheme: string;
  onboardingCountryCode: string | null;
  showAuthGateway: boolean;
}) {
  const { user } = useAuthSession();

  return (
    <AuthSessionSurface userId={user?.id ?? null}>
      <AppMessageProvider>
        <Profiler id="SubscriptionProvider.subtree" onRender={recordVitePocReactProfile}>
          <SubscriptionProvider>
            <Profiler id="ThemeProvider.subtree" onRender={recordVitePocReactProfile}>
              <ThemeProvider initialTheme={initialTheme}>
                <Profiler id="RouteTransitionProvider.subtree" onRender={recordVitePocReactProfile}>
                  <RouteTransitionProvider>
                    <Profiler id="MobileAuthGateway" onRender={recordVitePocReactProfile}>
                      {showAuthGateway ? <MobileAuthGateway countryCode={onboardingCountryCode} /> : null}
                    </Profiler>
                    <OfflineRouteOverlay />
                    {children}
                  </RouteTransitionProvider>
                </Profiler>
              </ThemeProvider>
            </Profiler>
          </SubscriptionProvider>
        </Profiler>
      </AppMessageProvider>
    </AuthSessionSurface>
  );
}
