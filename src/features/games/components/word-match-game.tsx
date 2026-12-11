"use client";

/* eslint-disable react-hooks/set-state-in-effect */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";

import { useAuthSession } from "@/features/auth/auth-client";
import { useSubscription } from "@/features/subscriptions/subscription-client";
import { UpgradeDialog } from "@/features/subscriptions/components/upgrade-dialog";
import { TIER_STYLES } from "@/data/tiers";
import { useLocale, useT } from "@/i18n/locale-provider";
import { cn } from "@/lib/utils";
import { canUseSuperWater, formatSuperWaterText } from "@/lib/super-water";
import {
  buildLevelConfig,
  getHighestTierForLevel,
  getPointsForLevel,
  isGameLevelLocked,
} from "../game-levels";
import { generateWordMatchItems } from "../game-cards";
import { useGameProgressStore } from "../game-progress-store";
import { useGameSounds } from "../use-game-sounds";
import { useGameTimer } from "../game-timer";
import { addGamePointsAction } from "../game-actions";
import { refreshLeaderboardPositions } from "@/features/leaderboard/leaderboard-refresh";
import type { WordMatchItem } from "../game-types";
import { GAME_BACKGROUND_SOURCES, GameShell } from "./game-shell";
import { GameHeader } from "./game-header";
import { GameStartSplash } from "./game-start-splash";
import { GameResultScreen } from "./game-result-screen";
import { GameUITransition } from "./game-ui-transition";

type WordMatchPhase = "splash" | "playing" | "completed" | "failed";

const WORD_MATCH_SOUND_RATE_STEP = 0.1;
const WORD_MATCH_SOUND_MAX_RATE = 2.5;

interface WordMatchGameProps {
  initialLevel: number;
}

interface LineDef {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  tier: import("@/types/domain").Tier;
}

export function WordMatchGame({ initialLevel }: WordMatchGameProps) {
  const t = useT();
  const { locale } = useLocale();
  const { user, refreshProfile, updateProfileField } = useAuthSession();
  const { entitlements, refreshEntitlements } = useSubscription();
  const sounds = useGameSounds();
  const startLevel = useGameProgressStore((state) => state.startLevel);
  const completeLevel = useGameProgressStore((state) => state.completeLevel);
  const selectedLanguage = useGameProgressStore((state) => state.selectedLanguage);

  const [level, setLevel] = useState(initialLevel);
  const [phase, setPhase] = useState<WordMatchPhase>("splash");
  const [showSplash, setShowSplash] = useState(true);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [items, setItems] = useState<WordMatchItem[]>(() =>
    generateInitialItems(level, selectedLanguage),
  );
  const [lines, setLines] = useState<LineDef[]>([]);

  const config = useMemo(
    () => buildLevelConfig(level, "wordMatch", selectedLanguage),
    [level, selectedLanguage],
  );

  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const boardRef = useRef<HTMLDivElement | null>(null);
  const boardWrapperRef = useRef<HTMLDivElement | null>(null);
  const correctMatchStreakRef = useRef(0);

  const handleTimeExpired = useCallback(() => {
    setPhase("failed");
  }, []);

  const handleTick = useCallback(
    (remainingSeconds: number) => {
      if (remainingSeconds <= 3 && remainingSeconds > 0) {
        sounds.tickHigh();
      } else if (remainingSeconds <= 10 && remainingSeconds > 0) {
        sounds.tickLow();
      }
    },
    [sounds],
  );

  const { remaining, reset } = useGameTimer({
    seconds: config.seconds,
    running: phase === "playing",
    onExpired: handleTimeExpired,
    onTick: handleTick,
  });

  useEffect(() => {
    startLevel("wordMatch", level);
    const nextItems = generateInitialItems(level, selectedLanguage);
    setItems(nextItems);
    setLines([]);
    setPhase("splash");
    setShowSplash(true);
    correctMatchStreakRef.current = 0;
    reset(config.seconds);
  }, [level, config.seconds, selectedLanguage, startLevel, reset]);

  const isFreePlan = entitlements?.effectivePlan === "free" || !entitlements;

  const handleSplashComplete = useCallback(() => {
    if (isGameLevelLocked(level) && isFreePlan) {
      setUpgradeOpen(true);
      return;
    }
    setPhase("playing");
  }, [level, isFreePlan]);

  const updateLines = useCallback(() => {
    const board = boardRef.current;
    const wrapper = boardWrapperRef.current;
    if (!board || !wrapper) {
      setLines([]);
      return;
    }

    const wrapperRect = wrapper.getBoundingClientRect();
    const nextLines: LineDef[] = [];
    const connectedPairIds = new Set<string>();

    for (const item of items) {
      if (!item.matched) continue;
      const pair = items.find(
        (other) =>
          other.card.sourceKey === item.card.sourceKey &&
          other.id !== item.id,
      );
      if (!pair) continue;

      const pairId = [item.id, pair.id].sort().join(":");
      if (connectedPairIds.has(pairId)) continue;
      connectedPairIds.add(pairId);

      const a = itemRefs.current[item.id];
      const b = itemRefs.current[pair.id];
      if (!a || !b) continue;

      const rectA = a.getBoundingClientRect();
      const rectB = b.getBoundingClientRect();

      nextLines.push({
        id: pairId,
        x1: rectA.left + rectA.width / 2 - wrapperRect.left,
        y1: rectA.top + rectA.height / 2 - wrapperRect.top,
        x2: rectB.left + rectB.width / 2 - wrapperRect.left,
        y2: rectB.top + rectB.height / 2 - wrapperRect.top,
        tier: item.card.tier,
      });
    }

    setLines(nextLines);
  }, [items]);

  useEffect(() => {
    updateLines();
  }, [updateLines]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const handle = () => updateLines();
    window.addEventListener("resize", handle);
    window.addEventListener("scroll", handle, true);
    window.visualViewport?.addEventListener("resize", handle);
    window.visualViewport?.addEventListener("scroll", handle);

    return () => {
      window.removeEventListener("resize", handle);
      window.removeEventListener("scroll", handle, true);
      window.visualViewport?.removeEventListener("resize", handle);
      window.visualViewport?.removeEventListener("scroll", handle);
    };
  }, [updateLines]);

  useEffect(() => {
    if (phase !== "playing") return;

    const allMatched = items.length > 0 && items.every((item) => item.matched);
    if (allMatched) {
      const points = getPointsForLevel(level);
      completeLevel("wordMatch", level);
      if (user) {
        updateProfileField({
          gamePoints: (user.profile.gamePoints ?? 0) + points,
        });
        void addGamePointsAction(level).then(async (result) => {
          if (result.status !== "success") {
            if (result.message === "game_level_locked") {
              await refreshEntitlements();
              setUpgradeOpen(true);
            }
            return;
          }
          await refreshProfile();
          refreshLeaderboardPositions();
        });
      }
      setPhase("completed");
    }
  }, [items, phase, level, sounds, completeLevel, user, refreshProfile, refreshEntitlements, updateProfileField]);

  const handleItemClick = useCallback(
    (id: string) => {
      if (phase !== "playing") return;

      setItems((prev) => {
        const clicked = prev.find((item) => item.id === id);
        if (!clicked || clicked.matched || clicked.selected) return prev;

        const selectedItems = prev.filter((item) => item.selected);

        if (selectedItems.length === 0) {
          sounds.select();
          return prev.map((item) =>
            item.id === id ? { ...item, selected: true } : item,
          );
        }

        const first = selectedItems[0];
        if (first.id === id) return prev;

        const isMatch =
          first.card.sourceKey === clicked.card.sourceKey &&
          first.side !== clicked.side;

        if (isMatch) {
          correctMatchStreakRef.current += 1;
          const isFinalMatch = prev.every(
            (item) => item.matched || item.id === first.id || item.id === clicked.id,
          );
          if (isFinalMatch) {
            sounds.passed();
          } else {
            sounds.correct({
              playbackRate: Math.min(
                1 + (correctMatchStreakRef.current - 1) * WORD_MATCH_SOUND_RATE_STEP,
                WORD_MATCH_SOUND_MAX_RATE,
              ),
            });
          }
          return prev.map((item) => {
            if (item.id === first.id || item.id === clicked.id) {
              return { ...item, matched: true, selected: false };
            }
            return item;
          });
        }

        correctMatchStreakRef.current = 0;
        sounds.incorrect();
        window.setTimeout(() => {
          setItems((current) =>
            current.map((item) =>
              item.id === first.id || item.id === clicked.id
                ? { ...item, shake: false, selected: false }
                : item,
            ),
          );
        }, 600);

        return prev.map((item) => {
          if (item.id === first.id || item.id === clicked.id) {
            return { ...item, selected: true, shake: true };
          }
          return item;
        });
      });
    },
    [phase, sounds],
  );

  const handleNextLevel = useCallback(() => {
    setLevel((prev) => prev + 1);
  }, []);

  const handleTryAgain = useCallback(() => {
    const nextItems = generateInitialItems(level, selectedLanguage);
    setItems(nextItems);
    setLines([]);
    setPhase("splash");
    setShowSplash(true);
    correctMatchStreakRef.current = 0;
    reset(config.seconds);
  }, [level, selectedLanguage, config.seconds, reset]);

  const { termItems, meaningItems } = useMemo(() => {
    return {
      termItems: items.filter((item) => item.side === "term"),
      meaningItems: items.filter((item) => item.side === "meaning"),
    };
  }, [items]);

  const matchedCount = useMemo(
    () => items.filter((item) => item.matched && item.side === "term").length,
    [items],
  );
  const totalPairs = config.cardCount;
  const superWaterFont = canUseSuperWater(locale);
  const progressLabel = t("games.wordMatch.progress", {
    matched: matchedCount,
    total: totalPairs,
  });

  return (
    <GameShell
      backgroundSrc={GAME_BACKGROUND_SOURCES.wordMatch}
      backgroundOverlay="rgb(2 6 23 / 0.58)"
      exitButtonVisible={phase !== "completed" && phase !== "failed"}
    >
      <GameHeader
        level={phase === "completed" ? level + 1 : level}
        remainingSeconds={remaining}
        progressLabel={progressLabel}
      />

      {showSplash ? (
        <GameStartSplash
          game="wordMatch"
          level={level}
          tier={getHighestTierForLevel(level)}
          onComplete={handleSplashComplete}
          onExited={() => setShowSplash(false)}
        />
      ) : null}

      <GameUITransition
        screenKey={phase === "completed" || phase === "failed" ? `result-${phase}` : "game"}
        direction={phase === "failed" ? "backward" : "forward"}
      >
        {phase === "completed" || phase === "failed" ? (
          <GameResultScreen
            game="wordMatch"
            level={level}
            success={phase === "completed"}
            points={phase === "completed" ? getPointsForLevel(level) : undefined}
            onPrimary={phase === "completed" ? handleNextLevel : handleTryAgain}
          />
        ) : (
          <div className="flex flex-1 flex-col overflow-hidden p-4">
          <div
            ref={boardWrapperRef}
            className="relative flex flex-1 flex-row gap-4"
          >
            <svg
              className="pointer-events-none absolute inset-0 z-0 h-full w-full"
              style={{ overflow: "visible" }}
            >
              {lines.map((line) => {
                const length = Math.hypot(line.x2 - line.x1, line.y2 - line.y1);

                return (
                <line
                  key={line.id}
                  x1={line.x1}
                  y1={line.y1}
                  x2={line.x2}
                  y2={line.y2}
                  className={cn("animate-word-match-line-connect stroke-[3px]", getTierStrokeClass(line.tier))}
                  strokeLinecap="round"
                  style={{ "--word-match-line-length": length } as CSSProperties}
                />
                );
              })}
            </svg>

            <div
              ref={boardRef}
              className="relative z-10 flex flex-1 flex-col gap-2 overflow-y-auto py-2 max-sm:gap-4"
            >
              <h3 className={cn("text-center text-xs font-bold uppercase tracking-wider text-white", superWaterFont && "font-super-water")}>
                {formatSuperWaterText(locale, t("games.wordMatch.termColumn")).toLocaleUpperCase("en-US")}
              </h3>
              <div className="flex flex-1 flex-col justify-center gap-2">
                {termItems.map((item) => (
                  <MatchButton
                    key={item.id}
                    item={item}
                    ref={(el) => {
                      itemRefs.current[item.id] = el;
                    }}
                    onClick={() => handleItemClick(item.id)}
                  />
                ))}
              </div>
            </div>

            <div className="relative z-10 flex flex-1 flex-col gap-2 overflow-y-auto py-2 max-sm:gap-4">
              <h3 className={cn("text-center text-xs font-bold uppercase tracking-wider text-white", superWaterFont && "font-super-water")}>
                {formatSuperWaterText(locale, t("games.wordMatch.meaningColumn")).toLocaleUpperCase("en-US")}
              </h3>
              <div className="flex flex-1 flex-col justify-center gap-2">
                {meaningItems.map((item) => (
                  <MatchButton
                    key={item.id}
                    item={item}
                    ref={(el) => {
                      itemRefs.current[item.id] = el;
                    }}
                    onClick={() => handleItemClick(item.id)}
                  />
                ))}
              </div>
            </div>
          </div>
          </div>
        )}
      </GameUITransition>

      <UpgradeDialog
        open={upgradeOpen}
        errorCode={upgradeOpen ? "game_level_locked" : null}
        onOpenChange={setUpgradeOpen}
      />
    </GameShell>
  );
}

interface MatchButtonProps {
  item: WordMatchItem;
  onClick: () => void;
}

const MatchButton = ({ item, onClick, ref }: MatchButtonProps & { ref?: React.Ref<HTMLButtonElement> }) => {
  const tierStyle = TIER_STYLES[item.card.tier];
  const label = item.side === "term" ? item.card.term : item.card.translation;

  return (
    <button
      ref={ref}
      type="button"
      disabled={item.matched}
      data-word-match-source-key={item.card.sourceKey}
      data-word-match-side={item.side}
      data-word-match-selected={item.selected ? "true" : "false"}
      data-word-match-matched={item.matched ? "true" : "false"}
      onClick={onClick}
      className={cn(
        "relative z-20 w-full rounded-lg px-3 py-4 text-center text-sm font-semibold text-white transition-[background-color,box-shadow,transform] duration-300 active:scale-95 max-sm:mx-auto max-sm:max-w-[90%]",
        "disabled:cursor-default",
        tierStyle.accent,
        item.matched && "!bg-slate-950",
        item.selected && "scale-[1.02] shadow-lg ring-2 ring-white/80 ring-offset-2 ring-offset-background",
        item.shake && "animate-word-match-shake",
      )}
    >
      {label}
    </button>
  );
};

function generateInitialItems(
  level: number,
  selectedLanguage: import("@/types/domain").LanguageCode | "all",
) {
  const config = buildLevelConfig(level, "wordMatch", selectedLanguage);
  return generateWordMatchItems(config.cardCount, config.tiers, selectedLanguage);
}

function getTierStrokeClass(tier: import("@/types/domain").Tier): string {
  const map: Record<import("@/types/domain").Tier, string> = {
    A1: "stroke-emerald-500 dark:stroke-emerald-400",
    A2: "stroke-sky-500 dark:stroke-sky-400",
    B1: "stroke-violet-500 dark:stroke-violet-400",
    B2: "stroke-amber-500 dark:stroke-amber-400",
    C1: "stroke-rose-500 dark:stroke-rose-400",
  };
  return map[tier];
}
