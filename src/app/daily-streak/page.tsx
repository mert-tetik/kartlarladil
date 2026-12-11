import type { Metadata } from "next";
import { requireAuthUser } from "@/features/auth/auth-session";
import { createTranslator } from "@/i18n/dictionaries";
import { getServerLocale } from "@/i18n/server";
import { buildMetadata } from "@/lib/seo/metadata";
import { DailyStreakPageClient } from "@/features/daily-streak/components/daily-streak-page-client";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getServerLocale();
  const t = createTranslator(locale);

  return buildMetadata({
    locale,
    title: t("dayStreak.title"),
    description: t("dayStreak.title"),
    pathname: "/daily-streak",
    noIndex: true,
  });
}

export default async function DailyStreakPage() {
  await requireAuthUser("/daily-streak");
  return <DailyStreakPageClient />;
}
