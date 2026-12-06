import { PageHeader } from "@/components/page-header";
import { DailyStreakPageClient } from "@/features/daily-streak/components/daily-streak-page-client";
import { ImageTranslatePageClient } from "@/features/cards/components/image-translate-page-client";
import { LeaderboardPageClient } from "@/features/leaderboard/components/leaderboard-page-client";
import { MissionsList } from "@/features/missions/components/missions-list";
import { AuthRequiredRoute } from "./auth-required-route";
import { useT } from "@/i18n/locale-provider";

export function DailyStreakRoute() {
  return (
    <AuthRequiredRoute>
      <DailyStreakPageClient />
    </AuthRequiredRoute>
  );
}

export function ImageTranslateRoute() {
  return (
    <AuthRequiredRoute>
      <ImageTranslatePageClient />
    </AuthRequiredRoute>
  );
}

export function LeaderboardRoute() {
  return (
    <AuthRequiredRoute>
      <LeaderboardPageClient />
    </AuthRequiredRoute>
  );
}

export function MissionsRoute() {
  const t = useT();
  return (
    <AuthRequiredRoute>
      <main className="flex min-h-screen flex-col bg-background">
        <div className="flex flex-1 flex-col px-4 pt-[var(--app-header-height)]">
          <h1 className="text-2xl font-bold text-foreground">{t("missions.title")}</h1>
          <p className="mt-1 text-sm text-foreground-secondary">{t("missions.subtitle")}</p>
          <MissionsList />
        </div>
      </main>
    </AuthRequiredRoute>
  );
}
