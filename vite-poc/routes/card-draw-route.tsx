import { useSearchParams } from "next/navigation";
import { LANGUAGES } from "@/data/languages";
import { TIERS } from "@/data/tiers";
import { CardDrawWorkbench } from "@/features/cards/components/card-draw-workbench";
import type { CardDrawTierFilter } from "@/features/cards/card-draw-preferences";
import type { LanguageCode } from "@/types/domain";

export function CardDrawRoute() {
  const searchParams = useSearchParams();
  const initialLanguage = asLanguageCode(searchParams.get("language"));
  const initialTier = asTier(searchParams.get("tier"));

  return (
    <section
      className="animate-screen-pop mx-auto h-full max-w-7xl px-4 py-10 max-lg:fixed max-lg:inset-x-0 max-lg:top-16 max-lg:bottom-[var(--mobile-nav-bar-height)] max-lg:h-auto max-lg:max-w-none max-lg:overflow-hidden max-lg:px-0 max-lg:py-0 sm:px-6 lg:px-8"
      data-card-draw-page
    >
      <CardDrawWorkbench initialLanguage={initialLanguage} initialTier={initialTier} />
    </section>
  );
}

function asLanguageCode(value: string | null): LanguageCode | undefined {
  if (!value) return undefined;
  return LANGUAGES.find((language) => language.code === value)?.code;
}

function asTier(value: string | null): CardDrawTierFilter | undefined {
  if (!value) return undefined;
  if (value === "all") return "all";
  return TIERS.find((tier) => tier === value);
}
