import { MemoryGameBoard } from "@/features/games/components/memory-game-board";
import { WordChallengeGame } from "@/features/games/components/word-challenge-game";
import { WordMatchGame } from "@/features/games/components/word-match-game";
import { useGameProgressStore } from "@/features/games/game-progress-store";

export function MemoryGameRoute() {
  const currentLevel = useGameProgressStore((state) => state.getProgress("memory").currentLevel);
  return <MemoryGameBoard initialLevel={currentLevel} />;
}

export function WordChallengeRoute() {
  const currentLevel = useGameProgressStore((state) => state.getProgress("wordChallenge").currentLevel);
  return <WordChallengeGame initialLevel={currentLevel} />;
}

export function WordMatchRoute() {
  const currentLevel = useGameProgressStore((state) => state.getProgress("wordMatch").currentLevel);
  return <WordMatchGame initialLevel={currentLevel} />;
}
