"use client";

import Image from "next/image";
import { useLocale, useT } from "@/i18n/locale-provider";
import type { NormalQuizItem } from "@/features/quiz/quiz-pool-types";
import { canUseSuperWater, formatSuperWaterText } from "@/lib/super-water";
import { cn } from "@/lib/utils";

export function QuizPracticeSwipePrompt({
  item,
  isRevealed = false,
  className,
}: {
  item: NormalQuizItem;
  isRevealed?: boolean;
  className?: string;
}) {
  const { locale } = useLocale();
  const t = useT();
  const learned = item.willLearn;
  const label = isRevealed
    ? t(learned ? "quiz.practiceSwipeLearnedPrompt" : "quiz.practiceSwipeProgressPrompt")
    : t("quiz.easyPracticeGuessAndTap");
  const badgeSource = learned
    ? "/card-status/kart_ogrenildi_madalyasi.webp"
    : "/card-status/kart_ogreniliyor_madalyasi.webp";

  return (
    <div
      className={cn("flex min-w-0 w-full items-center gap-2", className)}
      data-quiz-practice-prompt={learned ? "learned" : "progress"}
      data-revealed={isRevealed ? "true" : "false"}
    >
      <p
        className={cn(
          "line-clamp-2 min-w-0 flex-1 whitespace-normal text-start text-[22px] font-bold leading-[1]",
          learned ? "text-action-learned" : "text-action-learn",
          canUseSuperWater(locale) && "font-super-water",
        )}
        data-quiz-practice-prompt-text
      >
        {formatSuperWaterText(locale, label)}
      </p>
      <Image
        src={badgeSource}
        alt=""
        aria-hidden="true"
        width={44}
        height={44}
        className="size-10 shrink-0 object-contain"
        data-quiz-practice-prompt-badge
      />
    </div>
  );
}
