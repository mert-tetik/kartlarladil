"use client";

import { createPortal } from "react-dom";
import { useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { SuperWaterText } from "@/components/super-water-text";
import { getCardDesignTierPalette } from "@/features/cards/card-design-tier-palette";
import { VocabularyCardView } from "@/features/cards/components/vocabulary-card-view";
import { QuizSkipButton } from "@/features/quiz/components/quiz-skip-button";
import { SubscriptionDetailsRestrictionCta } from "@/features/subscriptions/components/subscription-details-restriction-cta";
import { useT } from "@/i18n/locale-provider";
import type { InventoryCard, VocabularyCard } from "@/types/domain";

const subscribeToPortalTarget = () => () => {};
const getPortalTargetSnapshot = () => document.body;
const getServerPortalTargetSnapshot = () => null;

export function LearnedCardLimitQuizView({
  card,
  inventoryCard,
  onSkip,
  onPurchaseSuccess,
}: {
  card: VocabularyCard;
  inventoryCard: InventoryCard;
  onSkip: () => void;
  onPurchaseSuccess?: () => void | Promise<void>;
}) {
  const t = useT();
  const [face, setFace] = useState<"front" | "back">("front");
  const portalTarget = useSyncExternalStore<HTMLElement | null>(
    subscribeToPortalTarget,
    getPortalTargetSnapshot,
    getServerPortalTargetSnapshot,
  );

  function handleCardKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    setFace((currentFace) => currentFace === "front" ? "back" : "front");
  }

  return (
    <>
      <section
        className="relative flex h-full min-h-0 w-full flex-1 overflow-hidden text-foreground"
        data-quiz-learned-card-limit
        data-testid="quiz-learned-card-limit"
      >
        <div
          className="pointer-events-none absolute inset-x-2 top-[6px] z-30 flex flex-col items-center gap-2 text-center"
          data-quiz-learned-card-limit-content
        >
          <h1
            aria-label={t("quiz.learnedCardLimitTitle")}
            className="text-4xl font-bold leading-[0.85] sm:text-5xl"
            style={{ color: getCardDesignTierPalette(card.tier).badge }}
          >
            <SuperWaterText>{t("quiz.learnedCardLimitTitle")}</SuperWaterText>
          </h1>
          <p className="max-w-[34rem] text-lg font-medium leading-snug text-muted-foreground sm:text-xl">
            {t("quiz.learnedCardLimitDescription")}
          </p>
        </div>
        <div className="absolute inset-0 z-10 flex translate-y-[35px] items-center justify-center px-4" data-quiz-learned-card-limit-card-stage>
          <div
            aria-label={`${card.term}: ${t("cards.flip")}`}
            className="relative aspect-[3/4] w-[min(61vw,17rem)] max-w-full shrink-0 cursor-pointer select-none overflow-hidden rounded-[12%/8.5%] shadow-sm shadow-black/30 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground"
            onClick={() => setFace((currentFace) => currentFace === "front" ? "back" : "front")}
            onKeyDown={handleCardKeyDown}
            role="button"
            tabIndex={0}
            data-quiz-learned-card-limit-card
          >
            <VocabularyCardView
              card={card}
              inventory={inventoryCard}
              owned
              initialFace="front"
              face={face}
              flippable={false}
              showActions={false}
              frontFit
              frontContentScale={1.1}
              className="h-full w-full"
            />
          </div>
        </div>
      </section>
      {portalTarget
        ? createPortal(
            <div
              className="fixed inset-x-0 bottom-0 z-[950] mx-auto flex w-full max-w-md flex-col gap-2 bg-background px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]"
              data-quiz-learned-card-limit-actions
              role="group"
              aria-label={t("quiz.learnedCardLimitTitle")}
            >
              <div className="relative w-full">
                <SubscriptionDetailsRestrictionCta
                  restrictionCode="free_learned_card_limit"
                  onPurchaseSuccess={onPurchaseSuccess}
                />
              </div>
              <QuizSkipButton
                buttonClassName="h-12 min-h-12"
                onClick={onSkip}
              />
            </div>,
            portalTarget,
          )
        : null}
    </>
  );
}
