"use client";

import { useRouter } from "next/navigation";
import { MobileDayStreakMenu } from "@/app/components/mobile-day-streak-menu";
import { useOptionalDailyStreak } from "@/features/daily-streak/daily-streak-client";
import { useLeaderboardData } from "@/features/leaderboard/use-leaderboard";

export function DailyStreakPageClient() {
  const router = useRouter();
  const streak = useOptionalDailyStreak();
  const { data } = useLeaderboardData({ mode: "streaks", refreshOnMount: true });

  return (
    <MobileDayStreakMenu
      open
      snapshot={streak?.snapshot ?? null}
      loading={streak?.loading ?? true}
      highestStreak={data?.viewer.streak ?? streak?.snapshot?.currentStreak ?? null}
      streakPosition={data?.viewer.streakPosition ?? null}
      onClose={() => router.replace("/")}
      onOpenLeaderboard={() => router.push("/leaderboard?mode=streaks")}
    />
  );
}
