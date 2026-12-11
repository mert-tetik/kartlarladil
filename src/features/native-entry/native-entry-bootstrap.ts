import { CARD_GROUPS } from "@/features/cards/card-group-definitions";
import { VOCABULARY_CARDS } from "@/data/cards";
import { getCardDefinition } from "@/data/card-definitions";
import { getCurrentAuthUser } from "@/features/auth/auth-session";
import {
  getCloudProgressStatsAction,
  listCloudInventoryAction,
  loadCustomCardsAction,
} from "@/features/inventory/cloud-actions";
import { getUserEntitlements } from "@/features/subscriptions/subscription-service";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { InventoryCard, VocabularyCard } from "@/types/domain";

export const NATIVE_ENTRY_SCHEMA_VERSION = 2;
export const MAX_NATIVE_CARDS = 100;
export const MAX_NATIVE_DRAW_CARDS = 64;

export interface NativeEntryCardSummary {
  id: string;
  sourceKey: string;
  term: string;
  translation: string;
  translations: Record<string, string>;
  pronunciation: string;
  example: string;
  language: string;
  tier: string;
  termKind: string;
  status: string;
  correctCount: number;
  addedAt: string;
  learnedAt: string | null;
  definition: string | null;
}

function getPoints(profile: NonNullable<Awaited<ReturnType<typeof getCurrentAuthUser>>>["profile"]) {
  return (
    (profile.aiPracticePoints ?? 0) +
    (profile.chestPoints ?? 0) +
    (profile.streakPoints ?? 0) +
    (profile.missionPoints ?? 0) +
    (profile.quizResultPoints ?? 0) +
    (profile.gamePoints ?? 0) +
    (profile.gemPoints ?? 0)
  );
}

function toSummary(card: VocabularyCard, inventory?: InventoryCard, uiLocale = "en"): NativeEntryCardSummary {
  return {
    id: inventory?.cardId ?? card.sourceKey,
    sourceKey: card.sourceKey,
    term: card.term,
    translation: card.translation,
    translations: card.translations,
    pronunciation: card.pronunciation,
    example: card.examples[0]?.sentence ?? card.example,
    language: card.language,
    tier: card.tier,
    termKind: card.termKind,
    status: inventory?.status ?? "active",
    correctCount: inventory?.correctCount ?? 0,
    addedAt: inventory?.addedAt ?? "",
    learnedAt: inventory?.learnedAt ?? null,
    definition: getCardDefinition(card, uiLocale as Parameters<typeof getCardDefinition>[1]),
  };
}

function mapInventoryCards(inventory: InventoryCard[], customCards: VocabularyCard[], uiLocale: string) {
  const cardsByKey = new Map<string, VocabularyCard>();
  for (const card of [...VOCABULARY_CARDS, ...customCards]) {
    cardsByKey.set(card.sourceKey, card);
    cardsByKey.set(card.id, card);
  }

  return inventory.slice(0, MAX_NATIVE_CARDS).flatMap((inventoryCard) => {
    const card = cardsByKey.get(inventoryCard.cardId);
    return card ? [toSummary(card, inventoryCard, uiLocale)] : [];
  });
}

function getDrawCards(language: string, ownedCards: readonly NativeEntryCardSummary[], uiLocale: string) {
  const ownedKeys = new Set(ownedCards.flatMap((card) => [card.id, card.sourceKey]));
  return VOCABULARY_CARDS
    .filter((card) => card.language === language && !ownedKeys.has(card.id) && !ownedKeys.has(card.sourceKey))
    .slice(0, MAX_NATIVE_DRAW_CARDS)
    .map((card) => toSummary(card, undefined, uiLocale));
}

function getCurrentStreak(activityDates: readonly string[]) {
  if (activityDates.length === 0) return 0;
  const dates = new Set(activityDates);
  const latest = new Date(`${activityDates[0]}T12:00:00Z`);
  if (Number.isNaN(latest.getTime())) return 0;

  let streak = 0;
  for (;;) {
    const dateKey = latest.toISOString().slice(0, 10);
    if (!dates.has(dateKey)) break;
    streak += 1;
    latest.setUTCDate(latest.getUTCDate() - 1);
  }
  return streak;
}

export async function buildNativeEntryBootstrap() {
  const user = await getCurrentAuthUser();
  if (!user) {
    return {
      schemaVersion: NATIVE_ENTRY_SCHEMA_VERSION,
      authenticated: false,
      onboardingCompleted: false,
      cards: [],
      drawCards: [],
      cardGroups: CARD_GROUPS.map((group) => group.id),
    };
  }

  const [inventoryResult, customCardsResult, progressResult, entitlements, dailyLoginResult] = await Promise.all([
    listCloudInventoryAction(),
    loadCustomCardsAction(),
    getCloudProgressStatsAction(),
    getUserEntitlements(user.id),
    createSupabaseServerClient().then((supabase) => supabase
      .from("user_daily_logins")
      .select("activity_date")
      .eq("user_id", user.id)
      .order("activity_date", { ascending: false })
      .limit(366)),
  ]);

  if (inventoryResult.status !== "success" || !inventoryResult.data) {
    throw new Error("inventory_unavailable");
  }

  const customCards = customCardsResult.status === "success" ? customCardsResult.data ?? [] : [];
  const uiLocale = user.profile.preferredUiLocale ?? "en";
  const cards = mapInventoryCards(inventoryResult.data.cards, customCards, uiLocale);
  const learningLanguage = user.profile.preferredLanguageCode ?? "en";
  const languageCards = cards.filter((card) => card.language === learningLanguage);
  const activeCards = languageCards.filter((card) => card.status !== "learned");
  const learnedCards = languageCards.filter((card) => card.status === "learned");
  const workedCards = activeCards.filter((card) => card.correctCount > 0);
  const progress = progressResult.status === "success" ? progressResult.data : null;

  return {
    schemaVersion: NATIVE_ENTRY_SCHEMA_VERSION,
    authenticated: true,
    userId: user.id,
    email: user.email,
    displayName: user.profile.displayName ?? "",
    points: getPoints(user.profile),
    uiLocale: user.profile.preferredUiLocale ?? "en",
    learningLanguage,
    themeId: user.profile.theme ?? "default-dark",
    profilePictureIndex: user.profile.profilePictureIndex ?? 0,
    onboardingCompleted: user.profile.onboardingCompleted,
    activeCount: activeCards.length,
    workedCount: workedCards.length,
    learnedCount: learnedCards.length,
    currentStreak: getCurrentStreak((dailyLoginResult.data ?? []).map((row) => row.activity_date)),
    streakDates: (dailyLoginResult.data ?? []).map((row) => row.activity_date),
    blueGems: user.profile.blueGems,
    greenGems: user.profile.greenGems,
    purpleGems: user.profile.purpleGems,
    medals: user.profile.quizResultMedals,
    rankIcon: progress?.rank.icon ?? "trophy",
    rankLabel: progress?.rank.id ?? "baslangic",
    subscription: {
      plan: entitlements.effectivePlan,
      status: entitlements.status,
      endsAt: entitlements.endsAt,
    },
    cards,
    drawCards: getDrawCards(learningLanguage, cards, uiLocale),
    cardGroups: CARD_GROUPS.map((group) => group.id),
  };
}
