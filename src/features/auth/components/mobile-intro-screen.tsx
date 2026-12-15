"use client";

import { useEffect, useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { VocabularyCardDesign } from "@/features/cards/components/card-design-reference-preview";
import { getCardDesignTierPalette } from "@/features/cards/card-design-tier-palette";
import {
  getMobileIntroCardSample,
  MOBILE_INTRO_CARD_TIERS,
} from "@/features/auth/mobile-intro-card-samples";
import type { CardDesignTestSample } from "@/features/cards/card-design-test-sample";
import { useLocale, useT } from "@/i18n/locale-provider";
import { useDetectedLocale } from "@/i18n/use-detected-locale";
import { MobileIntroEyes } from "@/features/auth/components/mobile-intro-eyes";
import { canUseSuperWater, formatSuperWaterText } from "@/lib/super-water";
import type { LocaleCode } from "@/types/domain";

interface MobileIntroScreenProps {
  onStartLearning: () => void;
  onLogin: () => void;
  backgroundOnly?: boolean;
  keepOrangeBackground?: boolean;
}

interface IntroCard {
  sample: CardDesignTestSample;
  tilt: number;
  positionJitter: number;
}

const INITIAL_NATIVE_LANGUAGE: LocaleCode = "tr";
const INTRO_CARD_ROTATION_INTERVAL_MS = 2_600;
const INITIAL_INTRO_CARDS: IntroCard[] = MOBILE_INTRO_CARD_TIERS.map(
  (tier, index) => ({
    sample: getMobileIntroCardSample(INITIAL_NATIVE_LANGUAGE, tier),
    tilt: [-10, 2, 11][index]!,
    positionJitter: [-2, 1, 3][index]!,
  }),
);

function shuffle<T>(values: readonly T[]): T[] {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

function randomBetween(min: number, max: number) {
  return min + Math.random() * (max - min);
}

function createRandomIntroCards(nativeLanguage: LocaleCode): IntroCard[] {
  const tiers = shuffle(MOBILE_INTRO_CARD_TIERS);

  return tiers.map((tier) => ({
    sample: getMobileIntroCardSample(nativeLanguage, tier),
    tilt: randomBetween(-13, 13),
    positionJitter: randomBetween(-4, 4),
  }));
}

export function MobileIntroScreen({
  onStartLearning,
  backgroundOnly = false,
  keepOrangeBackground = false,
}: MobileIntroScreenProps) {
  const t = useT();
  const { locale: uiLocale } = useLocale();
  const detectedLocale = useDetectedLocale();
  const introTitle = formatSuperWaterText(uiLocale, t("auth.intro.title"));
  const usesSuperWater = canUseSuperWater(uiLocale);
  const [cards, setCards] = useState(INITIAL_INTRO_CARDS);
  const [focusedCardId, setFocusedCardId] = useState(
    INITIAL_INTRO_CARDS[1]!.sample.cardId,
  );
  useEffect(() => {
    if (backgroundOnly) return;

    const frame = window.requestAnimationFrame(() => {
      const randomizedCards = createRandomIntroCards(detectedLocale);
      setCards(randomizedCards);
      setFocusedCardId(
        randomizedCards[Math.floor(Math.random() * randomizedCards.length)]!
          .sample.cardId,
      );
    });

    return () => window.cancelAnimationFrame(frame);
  }, [backgroundOnly, detectedLocale]);

  useEffect(() => {
    if (backgroundOnly || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const intervalId = window.setInterval(() => {
      setFocusedCardId((currentCardId) => {
        const currentIndex = cards.findIndex(
          (card) => card.sample.cardId === currentCardId,
        );
        const nextIndex =
          currentIndex < 0 ? 0 : (currentIndex + 1) % cards.length;
        return cards[nextIndex]!.sample.cardId;
      });
    }, INTRO_CARD_ROTATION_INTERVAL_MS);

    return () => window.clearInterval(intervalId);
  }, [backgroundOnly, cards]);

  if (backgroundOnly) {
    return (
      <div
        aria-hidden="true"
        data-mobile-intro-background
        className={`pointer-events-none fixed inset-0 z-[100] ${keepOrangeBackground ? "bg-[#f76808]" : "bg-[#FCF3DD]"}`}
      />
    );
  }

  const unfocusedCards = cards.filter(
    (card) => card.sample.cardId !== focusedCardId,
  );
  const focusedCard =
    cards.find((card) => card.sample.cardId === focusedCardId) ?? cards[0]!;
  const focusedTierColor = getCardDesignTierPalette(
    focusedCard.sample.tier,
  ).badge;

  return (
    <main
      data-gateway-flow-screen
      data-mobile-intro-screen
      data-vite-offline-allow-descendants="true"
      className="relative flex min-h-[100dvh] w-full flex-col overflow-x-hidden overflow-y-auto bg-[#FCF3DD] px-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))] text-[#f76808]"
    >
      <div className="absolute inset-x-6 bottom-0 z-10 flex h-[max(716px,calc(100dvh-128px))] flex-col">
        <div
          data-gateway-flow-item
          data-gateway-flow-order="0"
          className="relative mx-auto flex min-h-[18rem] w-full max-w-sm flex-1 items-center justify-center"
          role="group"
          aria-label="Vocabulary card examples"
        >
          <div className="mobile-intro-card-stage-position absolute inset-0">
            {cards.map((card) => {
              const isFocused = card.sample.cardId === focusedCardId;
              const sideIndex = unfocusedCards.indexOf(card);
              const horizontalOffset = isFocused ? 0 : sideIndex === 0 ? -55 : 55;
              const verticalOffset = isFocused ? -7 : 17 + card.positionJitter;
              const rotation = isFocused
                ? card.tilt * 0.3
                : (sideIndex === 0 ? -1 : 1) * (8 + Math.abs(card.tilt) * 0.3);

              return (
                <div
                  key={card.sample.cardId}
                  role="button"
                  tabIndex={0}
                  aria-label={`${card.sample.term}, ${card.sample.translation}, ${card.sample.tier}`}
                  aria-pressed={isFocused}
                  data-intro-vocab-card
                  data-card-language={card.sample.learningLanguage}
                  data-card-tier={card.sample.tier}
                  data-focused={isFocused ? "true" : "false"}
                  onClick={() => setFocusedCardId(card.sample.cardId)}
                  onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
                    if (event.target !== event.currentTarget) return;
                    if (event.key !== "Enter" && event.key !== " ") return;
                    event.preventDefault();
                    setFocusedCardId(card.sample.cardId);
                  }}
                  className="absolute left-1/2 top-1/2 aspect-[400/570] w-[44%] max-w-[160px] cursor-pointer select-none outline-none transition-transform duration-[680ms] ease-[cubic-bezier(0.85,0,0.15,1)] motion-reduce:transition-none focus-visible:drop-shadow-[0_0_12px_rgba(247,104,8,0.9)]"
                  style={{
                    transform: `translate3d(calc(-50% + ${horizontalOffset}%), calc(-50% + ${verticalOffset}%), 0) rotate(${rotation}deg) scale(${isFocused ? 1.04 : 0.76})`,
                    transformOrigin: "center",
                    zIndex: isFocused ? 3 : sideIndex + 1,
                  }}
                >
                  <VocabularyCardDesign sample={card.sample} />
                </div>
              );
            })}
          </div>
        </div>

        <section
          data-gateway-flow-item
          data-gateway-flow-order="1"
          className="mx-auto mb-[30px] w-full max-w-sm shrink-0 pb-2 text-center"
        >
          <h1 className={`translate-y-[30px] text-[2.25rem] leading-[1.05] font-bold tracking-tight text-black/70 sm:text-4xl${usesSuperWater ? " font-super-water" : ""}`}>
            {introTitle}
          </h1>
        </section>

        <div className="mx-auto w-full max-w-sm shrink-0 pb-0 text-center">
          <div
            data-gateway-flow-item
            data-gateway-flow-order="2"
            role="group"
            aria-label="Account actions"
            className="flex justify-center"
          >
            <div className="relative w-[92%] rounded-2xl">
              <div
                aria-hidden="true"
                className="absolute inset-0 z-0 translate-y-[6px] rounded-2xl transition-colors duration-[600ms] ease-in-out"
                style={{
                  backgroundColor: focusedTierColor,
                  filter: "brightness(0.72) saturate(1.06)",
                }}
              />
              <Button
                type="button"
                onClick={onStartLearning}
                className="relative z-10 h-14 w-full rounded-2xl font-sans text-[22px] font-bold text-white transition-colors duration-[600ms] ease-in-out hover:brightness-105 active:scale-[0.98]"
                style={{ backgroundColor: focusedTierColor }}
              >
                <span className="font-bold">{t("auth.intro.start")}</span>
              </Button>
            </div>
          </div>
        </div>

        <div
          data-gateway-flow-item
          data-gateway-flow-order="3"
          className="relative isolate mx-[-1.5rem] h-[244px] w-[calc(100%+3rem)] shrink-0 overflow-hidden"
        >
          <div
            aria-hidden="true"
            data-intro-eye-circle
            className="pointer-events-none absolute left-1/2 top-0 z-0 aspect-square w-[1200px] -translate-x-1/2 translate-y-[30px] rounded-full bg-[#f76808]"
          />
          <MobileIntroEyes className="relative z-10 mx-auto aspect-[667/416] w-[312px] translate-y-[30px]" />
        </div>
      </div>
    </main>
  );
}
