import type { ChestTier } from "@/features/quiz/chest-rewards";
import type { GameName } from "@/features/games/game-types";
import type { GemType } from "@/features/gems/gem-types";

export type MissionType = "add_cards" | "learn_cards" | "game_level" | "ai_practice";

export type MissionStatus = "locked" | "waiting" | "claimed";

export interface MissionPointsReward {
  kind: "points";
  amount: number;
}

export interface MissionChestReward {
  kind: "chest";
  tier: ChestTier;
}

export interface MissionGemReward {
  kind: "gems";
  gemType: GemType;
  amount: number;
  /** The original point reward this gem amount was converted from. */
  pointEquivalent: number;
}

export type MissionReward = MissionPointsReward | MissionChestReward | MissionGemReward;

export type MissionRewardOverrides = ReadonlyMap<string, MissionReward>;

export interface MissionDefinition {
  id: string;
  index: number;
  type: MissionType;
  requirement: number;
  reward: MissionReward;
  game?: GameName;
  characterId?: string;
}

export interface UserMission {
  missionId: string;
  progress: number;
  status: MissionStatus;
  claimedAt: string | null;
}

export interface MissionGameLevelProgress {
  bestMemoryLevel: number;
  bestWordChallengeLevel: number;
  bestWordMatchLevel: number;
}

export interface MissionProgressSnapshot extends MissionGameLevelProgress {
  totalCards: number;
  learnedCards: number;
  practicedCharacterIds: Set<string>;
}
