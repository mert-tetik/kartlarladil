import { TIER_REQUIREMENTS } from "@/data/tiers";
import { createId } from "@/lib/utils";
import type { InventoryCard, PracticeAttempt, PracticeMode, Tier, VocabularyCard } from "@/types/domain";

export function getTierRequirement(tier: Tier) {
  return TIER_REQUIREMENTS[tier];
}

export function createInventoryCard(cardId: string, now = new Date().toISOString()): InventoryCard {
  return {
    cardId,
    status: "active",
    correctCount: 0,
    addedAt: now,
  };
}

export function addCardToInventory(cards: InventoryCard[], cardId: string, now = new Date().toISOString()) {
  if (cards.some((card) => card.cardId === cardId)) {
    return cards;
  }

  return [...cards, createInventoryCard(cardId, now)];
}

export function applyAnswerProgress(
  inventoryCard: InventoryCard,
  vocabularyCard: VocabularyCard,
  isCorrect: boolean,
  now = new Date().toISOString(),
): InventoryCard {
  // Preserve the current production rule: mistakes do not erase earlier progress.
  const nextCorrectCount = isCorrect
    ? inventoryCard.correctCount + 1
    : inventoryCard.correctCount;
  const learned = nextCorrectCount >= getTierRequirement(vocabularyCard.tier);

  return {
    ...inventoryCard,
    correctCount: nextCorrectCount,
    status: learned ? "learned" : inventoryCard.status,
    learnedAt: learned ? inventoryCard.learnedAt ?? now : inventoryCard.learnedAt,
  };
}

export function createPracticeAttempt(input: {
  cardId: string;
  selectedAnswer: string;
  correctAnswer: string;
  isCorrect: boolean;
  mode: PracticeMode;
  now?: string;
}): PracticeAttempt {
  return {
    id: createId("attempt"),
    cardId: input.cardId,
    selectedAnswer: input.selectedAnswer,
    correctAnswer: input.correctAnswer,
    isCorrect: input.isCorrect,
    mode: input.mode,
    createdAt: input.now ?? new Date().toISOString(),
  };
}
