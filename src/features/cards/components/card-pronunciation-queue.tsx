"use client";

import { useEffect, useMemo } from "react";
import {
  enqueueCardPronunciation,
  hydrateCardPronunciationCache,
  shouldQueueCardPronunciation,
} from "@/features/cards/card-pronunciation-client";
import { customCardRegistry } from "@/features/cards/custom-card-registry";
import { useAuthSession } from "@/features/auth/auth-client";
import { useInventoryStore } from "@/features/inventory/inventory-store";

export function getMissingCustomCardPronunciationSourceKeys(
  cardIds: readonly string[],
  pendingCardIds: ReadonlySet<string>,
) {
  const sourceKeys: string[] = [];

  for (const cardId of cardIds) {
    if (pendingCardIds.has(cardId)) continue;

    const card = customCardRegistry.findById(cardId) ?? customCardRegistry.findBySourceKey(cardId);
    if (card && shouldQueueCardPronunciation(card)) {
      sourceKeys.push(card.sourceKey);
    }
  }

  return sourceKeys;
}

export function CardPronunciationQueue() {
  const { user } = useAuthSession();
  const cards = useInventoryStore((state) => state.cards);
  const hydrated = useInventoryStore((state) => state.hydrated);
  const cloudEnabled = useInventoryStore((state) => state.cloudEnabled);
  const cloudLoading = useInventoryStore((state) => state.cloudLoading);
  const ownerUserId = useInventoryStore((state) => state.ownerUserId);
  const pendingCardIds = useInventoryStore((state) => state.pendingCardIds);
  const cardIds = useMemo(() => cards.map((card) => card.cardId), [cards]);

  useEffect(() => {
    hydrateCardPronunciationCache();
  }, []);

  useEffect(() => {
    if (!user || !hydrated || !cloudEnabled || cloudLoading || ownerUserId !== user.id) return;

    let cancelled = false;
    const schedule = () => {
      if (cancelled) return;

      for (const sourceKey of getMissingCustomCardPronunciationSourceKeys(cardIds, pendingCardIds)) {
        enqueueCardPronunciation(sourceKey);
      }
    };
    const idleWindow = window as Window & {
      requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const idleId = idleWindow.requestIdleCallback?.(schedule, { timeout: 2_500 });
    const timerId = idleId === undefined ? window.setTimeout(schedule, 1_000) : undefined;

    return () => {
      cancelled = true;
      if (idleId !== undefined) idleWindow.cancelIdleCallback?.(idleId);
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
  }, [cardIds, cloudEnabled, cloudLoading, hydrated, ownerUserId, pendingCardIds, user]);

  return null;
}
