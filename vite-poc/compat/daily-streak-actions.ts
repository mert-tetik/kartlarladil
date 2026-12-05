import { getNativeBootstrap } from "./http";

export async function syncDailyStreakAction() {
  try {
    const { response, data } = await getNativeBootstrap();
    if (!response.ok || data.authenticated !== true) return { success: false as const, error: "unauthorized" as const };
    const loggedDates = Array.isArray(data.streakDates) ? data.streakDates.filter((value): value is string => typeof value === "string") : [];
    return {
      success: true as const,
      snapshot: {
        currentStreak: Number(data.currentStreak ?? 0),
        today: new Date().toISOString().slice(0, 10),
        loggedDates,
      },
    };
  } catch {
    return { success: false as const, error: "database_error" as const };
  }
}
