import { AppNavigation } from "@/components/app-navigation";
import { CookieNotice } from "@/components/cookie-notice";
import { RouteAwareShell } from "@/components/route-aware-shell";
import { SiteFooter } from "@/components/site-footer";
import { SlowConnectionMonitor } from "@/components/slow-connection-monitor";
import { OfflineRouteOverlay } from "@/app/offline/offline-route-overlay";
import { MobileLandingDashboard } from "@/app/components/mobile-landing-dashboard";
import { MobileDayStreakOverlayProvider } from "@/app/components/mobile-day-streak-overlay-provider";
import { AskOverlayProvider } from "@/features/ask/components/ask-overlay-provider";
import { CardPronunciationQueue } from "@/features/cards/components/card-pronunciation-queue";
import { GameLaunchCover } from "@/features/games/components/game-launch-cover";
import { useAuthSession } from "@/features/auth/auth-client";
import { PostPracticeLeaderboardConsentGate } from "@/features/leaderboard/components/post-practice-leaderboard-consent-gate";
import { LeaderboardOverlayProvider } from "@/features/leaderboard/components/leaderboard-overlay-provider";
import { OfflineNotesConversionOverlay } from "@/features/inventory/components/offline-notes-conversion-overlay";
import { OfflineInventorySync } from "@/features/inventory/offline-inventory-sync";
import { ProgressStatsProvider } from "@/features/progress/progress-client";
import { PushNotificationsProvider } from "@/features/push/components/push-notifications-provider";
import { QuizPoolAuthBoundary } from "@/features/quiz/components/quiz-pool-auth-boundary";
import { DailyStreakProvider } from "@/features/daily-streak/daily-streak-client";
import { LandingTutorial } from "@/features/tutorial/landing-tutorial";

export function VitePocAuthenticatedApp() {
  const { user } = useAuthSession();

  return (
    <>
      <QuizPoolAuthBoundary />
      <OfflineInventorySync />
      <DailyStreakProvider>
        <OfflineNotesConversionOverlay />
        <ProgressStatsProvider>
          <CardPronunciationQueue />
          <PushNotificationsProvider>
            <LeaderboardOverlayProvider>
              <MobileDayStreakOverlayProvider>
                <AskOverlayProvider>
                  <div className="flex min-h-screen flex-col bg-background text-foreground">
                    <AppNavigation user={user} />
                    <PostPracticeLeaderboardConsentGate />
                    <RouteAwareShell>
                      <MobileLandingDashboard />
                    </RouteAwareShell>
                    <GameLaunchCover />
                    <SiteFooter className="max-lg:hidden" />
                    <CookieNotice />
                    <LandingTutorial />
                  </div>
                  <OfflineRouteOverlay />
                  <SlowConnectionMonitor />
                </AskOverlayProvider>
              </MobileDayStreakOverlayProvider>
            </LeaderboardOverlayProvider>
          </PushNotificationsProvider>
        </ProgressStatsProvider>
      </DailyStreakProvider>
    </>
  );
}
