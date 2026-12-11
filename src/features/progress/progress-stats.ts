import { LANGUAGES } from "@/data/languages";
import { TIERS } from "@/data/tiers";
import { getInventoryCardMetadata, type InventoryCardView } from "@/features/inventory/inventory-selectors";
import type { InventoryCard } from "@/types/domain";
import type {
  LanguageCode,
  ProgressStats,
  RankDefinition,
  Tier,
  TierPoints,
} from "@/types/domain";

export const TIER_POINTS: TierPoints = {
  A1: 50,
  A2: 50,
  B1: 75,
  B2: 75,
  C1: 100,
};

export const RANKS: RankDefinition[] = [
  { id: "baslangic", label: "Başlangıç", minPoints: 0, icon: "trophy" },
  { id: "kart-ciragi", label: "Kart Çırağı", minPoints: 200, icon: "medal" },
  { id: "kelime-toplayici", label: "Kelime Toplayıcı", minPoints: 600, icon: "book" },
  { id: "dil-yolcusu", label: "Dil Yolcusu", minPoints: 1400, icon: "compass" },
  { id: "akici-ogrenci", label: "Akıcı Öğrenci", minPoints: 2800, icon: "graduation" },
  { id: "kelime-ustasi", label: "Kelime Ustası", minPoints: 7500, icon: "star" },
  { id: "cok-dilli", label: "Çok Dilli", minPoints: 20000, icon: "languages" },
  { id: "seckin-koleksiyoncu", label: "Seçkin Koleksiyoncu", minPoints: 40000, icon: "gem" },
  { id: "dil-bilgesi", label: "Dil Bilgesi", minPoints: 60000, icon: "crown" },
  { id: "efsane", label: "Efsane", minPoints: 100000, icon: "flame" },
];

export const RANK_ACCENT_COLORS = {
  baslangic: "#DD661D",
  "kart-ciragi": "#F9B14C",
  "kelime-toplayici": "#F26D3E",
  "dil-yolcusu": "#F2F2F4",
  "akici-ogrenci": "#FAC13E",
  "kelime-ustasi": "#7309BF",
  "cok-dilli": "#7609D1",
  "seckin-koleksiyoncu": "#0937AB",
  "dil-bilgesi": "#2492F8",
  efsane: "#9354F9",
} satisfies Record<RankDefinition["id"], string>;

export const EMPTY_PROGRESS_STATS = calculateProgressStats([]);

export function getPointsForTier(tier: Tier) {
  return TIER_POINTS[tier];
}

export function getRankForPoints(points: number) {
  return [...RANKS].reverse().find((rank) => points >= rank.minPoints) ?? RANKS[0];
}

export function getNextRankProgress(points: number) {
  const rank = getRankForPoints(points);
  const nextRank = RANKS.find((candidate) => candidate.minPoints > points) ?? null;

  if (!nextRank) {
    return {
      rank,
      nextRank,
      pointsToNextRank: 0,
      rankProgressPercent: 100,
    };
  }

  const currentFloor = rank.minPoints;
  const needed = nextRank.minPoints - currentFloor;
  const earned = Math.max(0, points - currentFloor);

  return {
    rank,
    nextRank,
    pointsToNextRank: Math.max(0, nextRank.minPoints - points),
    rankProgressPercent: Math.min(100, Math.round((earned / needed) * 100)),
  };
}

export function calculateProgressStats(items: InventoryCardView[]): ProgressStats {
  return calculateProgressStatsByMetadata(uniqueInventoryCards(items).map(({ inventory, card }) => ({
    id: card.id,
    language: card.language,
    tier: card.tier,
    status: inventory.status,
  })));
}

export function calculateProgressStatsFromInventory(cards: readonly InventoryCard[]): ProgressStats {
  return calculateProgressStatsByMetadata(getInventoryCardMetadata(cards).map(({ inventory, id, language, tier }) => ({
    id,
    language,
    tier,
    status: inventory.status,
  })));
}

function calculateProgressStatsByMetadata(items: Array<{
  id: string;
  language: LanguageCode;
  tier: Tier;
  status: InventoryCardView["inventory"]["status"];
}>): ProgressStats {
  const uniqueCards = uniqueInventoryMetadata(items);
  const tierStats = TIERS.map((tier) => ({ tier, total: 0, learned: 0, points: 0 }));
  const languageStats = LANGUAGES.map((language) => ({
    language: language.code,
    total: 0,
    learned: 0,
    points: 0,
  }));

  let totalPoints = 0;
  let learnedCards = 0;

  for (const item of uniqueCards) {
    const tierStat = tierStats.find((stat) => stat.tier === item.tier);
    const languageStat = languageStats.find((stat) => stat.language === item.language);

    tierStat!.total += 1;
    languageStat!.total += 1;

    if (item.status !== "learned") {
      continue;
    }

    const points = getPointsForTier(item.tier);
    learnedCards += 1;
    totalPoints += points;
    tierStat!.learned += 1;
    tierStat!.points += points;
    languageStat!.learned += 1;
    languageStat!.points += points;
  }

  const rankProgress = getNextRankProgress(totalPoints);

  return {
    totalPoints,
    totalCards: uniqueCards.length,
    activeCards: uniqueCards.length - learnedCards,
    learnedCards,
    tierStats,
    languageStats: languageStats as Array<{
      language: LanguageCode;
      total: number;
      learned: number;
      points: number;
    }>,
    ...rankProgress,
  };
}

export function mergeBonusPoints(stats: ProgressStats, bonusPoints: number): ProgressStats {
  if (bonusPoints <= 0) {
    return stats;
  }

  const totalPoints = stats.totalPoints + bonusPoints;
  const rankProgress = getNextRankProgress(totalPoints);

  return {
    ...stats,
    totalPoints,
    ...rankProgress,
  };
}

function uniqueInventoryCards(items: InventoryCardView[]) {
  const seen = new Set<string>();

  return items.filter((item) => {
    if (seen.has(item.card.id)) {
      return false;
    }

    seen.add(item.card.id);
    return true;
  });
}

function uniqueInventoryMetadata(items: Array<{
  id: string;
  language: LanguageCode;
  tier: Tier;
  status: InventoryCardView["inventory"]["status"];
}>) {
  const seen = new Set<string>();

  return items.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}
