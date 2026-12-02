"use client";

import Link from "next/link";
import { Crown, Leaf, Mountain, Sprout, TreePine } from "lucide-react";
import { TIER_STYLES } from "@/data/tiers";
import { getTierLabel } from "@/i18n/labels";
import { useLocale, useT } from "@/i18n/locale-provider";
import { canUseSuperWater, formatSuperWaterText } from "@/lib/super-water";
import { cn } from "@/lib/utils";
import { vibrate } from "@/lib/vibration";
import type { LanguageCode, Tier } from "@/types/domain";

const TIER_ICONS: Record<Tier, typeof Sprout> = {
  A1: Sprout,
  A2: Leaf,
  B1: TreePine,
  B2: Mountain,
  C1: Crown,
};

const AI_PRACTICE_TIERS: readonly Tier[] = ["A1", "B1", "C1"];

export function AiPracticeTierSelection({
  language,
  characterId,
  scenarioId,
}: {
  language: LanguageCode;
  characterId: string;
  scenarioId?: string;
}) {
  const t = useT();
  const { locale } = useLocale();
  const practicePath = (tier: Tier) => scenarioId
    ? `/ai-practice/${language}/${scenarioId}?mode=scenario&tier=${tier}`
    : `/ai-practice/${language}/${characterId}?tier=${tier}`;

  return (
    <div className="relative w-full">
      <div className="-translate-y-5 flex flex-col items-center justify-center gap-6 pt-6" data-ai-practice-tier-content>
        <h1 className={cn("text-center font-display text-3xl font-semibold text-foreground", canUseSuperWater(locale) && "font-super-water")}>
          {formatSuperWaterText(locale, t("page.aiPractice.tierSelectionTitle"))}
        </h1>

        <div className="grid w-full grid-cols-1 gap-3" data-ai-practice-tier-list>
          {AI_PRACTICE_TIERS.map((tier) => {
            const Icon = TIER_ICONS[tier];
            const tierAccent = TIER_STYLES[tier].accent;
            const tierFontClass = canUseSuperWater(locale) ? "font-super-water" : undefined;

            return (
              <Link
                key={tier}
                href={practicePath(tier)}
                onClick={() => vibrate("firm-tap")}
                className={`group flex min-h-28 w-full items-center gap-3 rounded-lg px-5 py-4 text-white shadow-sm transition-transform hover:scale-[1.02] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${tierAccent}`}
              >
                <Icon className="size-14 shrink-0 text-white" aria-hidden="true" />
                <span className={cn("text-center text-4xl font-semibold text-white", tierFontClass)}>
                  {formatSuperWaterText(locale, tier)}
                </span>
                <span className={cn("ml-auto text-right text-[clamp(1.5rem,6vw,1.875rem)] leading-tight font-semibold text-white/90", tierFontClass)}>
                  {formatSuperWaterText(locale, getTierLabel(tier, locale))}
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
