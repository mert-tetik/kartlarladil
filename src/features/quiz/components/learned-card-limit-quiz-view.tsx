"use client";

import { useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { SuperWaterText } from "@/components/super-water-text";
import { getCardDesignTierPalette } from "@/features/cards/card-design-tier-palette";
import { VocabularyCardView } from "@/features/cards/components/vocabulary-card-view";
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
}: {
  card: VocabularyCard;
  inventoryCard: InventoryCard;
  onSkip: () => void;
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

  if (!portalTarget) return null;

  return createPortal((
    <main
      className="fixed inset-0 z-[900] flex flex-col overflow-hidden bg-background px-5 text-foreground"
      data-quiz-learned-card-limit
      data-testid="quiz-learned-card-limit"
    >
      <section className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-y-auto overscroll-contain pb-4 pt-[max(1.5rem,env(safe-area-inset-top))] text-center">
        <h1
          aria-label={t("quiz.learnedCardLimitTitle")}
          className="text-2xl font-bold leading-tight sm:text-3xl"
          style={{ color: getCardDesignTierPalette(card.tier).badge }}
        >
          <SuperWaterText>{t("quiz.learnedCardLimitTitle")}</SuperWaterText>
        </h1>
        <p className="max-w-[34rem] text-base font-medium leading-relaxed text-muted-foreground sm:text-lg">
          {t("quiz.learnedCardLimitDescription")}
        </p>
        <div
          aria-label={`${card.term}: ${t("cards.flip")}`}
          className="mt-2 aspect-[3/4] h-[min(42vh,24rem)] max-h-full w-auto max-w-[82vw] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground"
          onClick={() => setFace((currentFace) => currentFace === "front" ? "back" : "front")}
          onKeyDown={handleCardKeyDown}
          role="button"
          tabIndex={0}
        >
          <VocabularyCardView
            card={card}
            inventory={inventoryCard}
            face={face}
            showActions={false}
            compact
            className="h-full w-full [&_[data-card-speak]]:hidden"
          />
        </div>
      </section>

      <footer className="relative z-10 mx-auto flex w-full max-w-md shrink-0 flex-col gap-3 bg-background pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="relative w-full">
          <SubscriptionDetailsRestrictionCta restrictionCode="free_learned_card_limit" />
        </div>
        <Button
          type="button"
          variant="secondary"
          className="h-12 w-full rounded-xl"
          onClick={onSkip}
        >
          {t("quiz.learnedCardLimitSkip")}
        </Button>
      </footer>
    </main>
  ), portalTarget);
}
