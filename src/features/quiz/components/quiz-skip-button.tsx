"use client";

import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/locale-provider";
import { cn } from "@/lib/utils";

export function QuizSkipButton({
  className,
  buttonClassName,
  disabled = false,
  hidden = false,
  onClick,
}: {
  className?: string;
  buttonClassName?: string;
  disabled?: boolean;
  hidden?: boolean;
  onClick: () => void;
}) {
  const t = useT();

  return (
    <div
      className={cn(
        "quiz-action-depth quiz-action-depth--skip w-full min-w-0",
        (disabled || hidden) && "quiz-action-depth--locked",
        className,
      )}
      data-quiz-action-hidden={hidden}
    >
      <Button
        type="button"
        variant="danger"
        className={cn(
          "quiz-action-scale h-9 min-h-9 w-full bg-rose-500 text-base text-white hover:bg-rose-600 disabled:opacity-100 sm:text-lg",
          buttonClassName,
        )}
        data-quiz-skip
        data-quiz-action-hidden={hidden}
        disabled={disabled || hidden}
        onClick={onClick}
      >
        {t("cards.skip")}
      </Button>
    </div>
  );
}
