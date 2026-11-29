"use client";

import Image from "next/image";
import { TUTORIAL_CHOICES } from "@/features/tutorial/tutorial-choice-options";
import { useLocale, useT } from "@/i18n/locale-provider";
import { canUseSuperWater, formatSuperWaterText } from "@/lib/super-water";
import { cn } from "@/lib/utils";

interface MobileCardAddActionButtonsProps {
  onOpenDraw: () => void;
  onOpenCreate: () => void;
  onOpenGroups: () => void;
}

export function MobileCardAddActionButtons({
  onOpenDraw,
  onOpenCreate,
  onOpenGroups,
}: MobileCardAddActionButtonsProps) {
  const { locale } = useLocale();
  const t = useT();
  const useSuperWater = canUseSuperWater(locale);

  return (
    <>
      {TUTORIAL_CHOICES.map((choice) => {
        const onClick = choice.key === "random"
          ? onOpenDraw
          : choice.key === "custom"
            ? onOpenCreate
            : onOpenGroups;
        const choiceColor = choice.key === "random"
          ? "bg-[#f59e0b] text-[#332417]"
          : choice.key === "custom"
            ? "bg-[#c026d3] text-white"
            : "bg-[#84cc16] text-[#202c16]";
        const label = t(choice.titleKey);

        return (
          <button
            key={choice.key}
            type="button"
            aria-label={label}
            data-empty-language-action={choice.key}
            onClick={onClick}
            className={cn(
              "flex min-h-16 w-full items-center gap-4 rounded-2xl px-4 py-2 text-left shadow-sm transition-transform active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground",
              choiceColor,
            )}
          >
            <Image
              src={choice.icon}
              alt=""
              width={56}
              height={56}
              className="size-14 shrink-0 object-contain"
              aria-hidden="true"
            />
            <span className={cn("min-w-0 text-xl font-bold leading-snug", useSuperWater && "font-super-water")}>
              {formatSuperWaterText(locale, label)}
            </span>
          </button>
        );
      })}
    </>
  );
}
