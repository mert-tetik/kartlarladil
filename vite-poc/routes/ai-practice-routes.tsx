import { useMemo } from "react";
import { Navigate, useParams, useSearchParams } from "react-router";
import { RouteLoadingState } from "@/components/route-loading-state";
import { isLanguageCode } from "@/data/languages";
import { TIERS } from "@/data/tiers";
import { useAuthSession } from "@/features/auth/auth-client";
import { getAiPracticeCharacter, getRandomOpeningLine } from "@/features/ai-practice/ai-practice-data";
import { getAiPracticeScenario, getScenarioOpeningLine } from "@/features/ai-practice/ai-practice-scenarios";
import { AiPracticeChatPanel } from "@/features/ai-practice/components/ai-practice-chat-panel";
import { AiPracticeCharacterSelection } from "@/features/ai-practice/components/ai-practice-character-selection";
import { AiPracticeTierSelection } from "@/features/ai-practice/components/ai-practice-tier-selection";
import type { AiPracticeMode } from "@/features/ai-practice/ai-practice-scenarios";
import { AuthRequiredRoute } from "./auth-required-route";
import { useSubscription } from "@/features/subscriptions/subscription-client";
import { useLocale, useT } from "@/i18n/locale-provider";
import { canUseSuperWater, formatSuperWaterText } from "@/lib/super-water";
import { cn } from "@/lib/utils";
import type { Tier } from "@/types/domain";

export function AiPracticeIndexRoute() {
  return <AuthRequiredRoute><AiPracticeIndexContent /></AuthRequiredRoute>;
}

function AiPracticeIndexContent() {
  const { user } = useAuthSession();
  if (!user) return null;
  const language = user.profile.preferredLanguageCode ?? "en";
  return <Navigate replace to={`/ai-practice/${language}/character`} />;
}

export function AiPracticeCharacterRoute() {
  const { language: rawLanguage } = useParams<{ language?: string }>();
  const [searchParams] = useSearchParams();
  const { locale } = useLocale();
  const t = useT();
  if (!rawLanguage || !isLanguageCode(rawLanguage)) return <Navigate replace to="/ai-practice" />;

  const rawTier = searchParams.get("tier");
  const tier: Tier = rawTier && (TIERS as readonly string[]).includes(rawTier) ? rawTier as Tier : "A1";
  const initialMode: AiPracticeMode = searchParams.get("mode") === "scenario" ? "scenario" : "character";

  return (
    <AuthRequiredRoute>
      <section className="animate-screen-pop mx-auto flex min-h-[calc(100dvh-8rem)] w-full max-w-7xl flex-col px-4 py-6 max-lg:h-full max-lg:min-h-0 max-lg:flex-1 max-lg:overflow-hidden max-lg:px-0 max-lg:py-4 sm:px-6 lg:px-8">
        <div className="flex w-full flex-1 min-h-0 flex-col">
          <div className="flex min-h-[4.75rem] shrink-0 flex-col items-center justify-center gap-0.5 px-4 py-2 text-center">
            <p className="font-display text-lg font-semibold leading-6 text-yellow-400 sm:text-xl sm:leading-7">
              {t("page.aiPractice.conversationPointsPrompt")}
            </p>
            <h1 className={cn("font-display text-2xl font-semibold text-foreground sm:text-3xl", canUseSuperWater(locale) && "font-super-water")}>
              {formatSuperWaterText(locale, t("page.aiPractice.charactersTitle"))}
            </h1>
          </div>
          <div className="mt-3 flex min-h-0 flex-1 overflow-hidden">
            <AiPracticeCharacterSelection language={rawLanguage} locale={locale} tier={tier} initialMode={initialMode} />
          </div>
        </div>
      </section>
    </AuthRequiredRoute>
  );
}

export function AiPracticeTierRoute() {
  const { language: rawLanguage } = useParams<{ language?: string }>();
  const [searchParams] = useSearchParams();
  const { entitlements, isLoading } = useSubscription();
  if (!rawLanguage || !isLanguageCode(rawLanguage)) return <Navigate replace to="/ai-practice" />;

  const rawCharacterId = searchParams.get("character");
  const scenarioMode = searchParams.get("mode") === "scenario";
  const scenarioId = searchParams.get("scenario");
  const scenario = scenarioMode && scenarioId ? getAiPracticeScenario(scenarioId) : null;
  if (scenarioMode && !scenario) return <Navigate replace to={`/ai-practice/${rawLanguage}/character`} />;
  if (!scenarioMode && (!rawCharacterId || !getAiPracticeCharacter(rawCharacterId))) {
    return <Navigate replace to={`/ai-practice/${rawLanguage}/character`} />;
  }
  if (scenario) {
    if (isLoading) return <RouteLoadingState idPrefix="vite-ai-practice-entitlement" />;
    if (entitlements?.effectivePlan !== "basic" && entitlements?.effectivePlan !== "pro") {
      return <Navigate replace to={`/ai-practice/${rawLanguage}/character?mode=scenario`} />;
    }
  }

  return (
    <AuthRequiredRoute>
      <section className="animate-screen-pop mx-auto flex min-h-full w-full max-w-7xl flex-col items-center justify-center px-4 py-6 max-lg:py-4 sm:px-6 lg:px-8">
        <AiPracticeTierSelection language={rawLanguage} characterId={scenario?.characterId ?? rawCharacterId!} scenarioId={scenario?.id} />
      </section>
    </AuthRequiredRoute>
  );
}

export function AiPracticeChatRoute() {
  const { language: rawLanguage, character: characterId } = useParams<{ language?: string; character?: string }>();
  const [searchParams] = useSearchParams();
  const { entitlements, isLoading } = useSubscription();
  const scenarioMode = searchParams.get("mode") === "scenario";
  const scenario = scenarioMode && characterId ? getAiPracticeScenario(characterId) : null;
  const character = characterId
    ? scenario
      ? getAiPracticeCharacter(scenario.characterId)
      : getAiPracticeCharacter(characterId)
    : null;
  const rawTier = searchParams.get("tier");
  const tier: Tier = rawTier && (TIERS as readonly string[]).includes(rawTier) ? rawTier as Tier : "A1";
  const initialOpeningLine = useMemo(() => {
    if (!character || !rawLanguage || !isLanguageCode(rawLanguage)) return "";
    return scenario ? getScenarioOpeningLine(scenario, rawLanguage) : getRandomOpeningLine(character, rawLanguage);
  }, [character, rawLanguage, scenario]);
  if (!rawLanguage || !isLanguageCode(rawLanguage) || !characterId) return <Navigate replace to="/ai-practice" />;
  if (scenarioMode && !scenario) return <Navigate replace to={`/ai-practice/${rawLanguage}`} />;
  if (!character) return <Navigate replace to={`/ai-practice/${rawLanguage}`} />;
  if (scenario) {
    if (isLoading) return <RouteLoadingState idPrefix="vite-ai-practice-chat-entitlement" />;
    if (entitlements?.effectivePlan !== "basic" && entitlements?.effectivePlan !== "pro") {
      return <Navigate replace to={`/ai-practice/${rawLanguage}/character?mode=scenario`} />;
    }
  }

  return (
    <AuthRequiredRoute>
      <section className="h-full w-full px-0 py-0" data-ai-practice-chat-page>
        <AiPracticeChatPanel character={character} initialOpeningLine={initialOpeningLine} language={rawLanguage} tier={tier} scenario={scenario ?? undefined} />
      </section>
    </AuthRequiredRoute>
  );
}
