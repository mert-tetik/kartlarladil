"use client";

import { useState } from "react";
import { MobileBottomSheetShell } from "@/components/mobile-bottom-sheet-shell";
import { useT } from "@/i18n/locale-provider";
import { cn } from "@/lib/utils";

const REVIEW_INTRO_STEP_KEYS = [
  "home.learnedReviewIntro.stepOne",
  "home.learnedReviewIntro.stepTwo",
  "home.learnedReviewIntro.stepThree",
] as const;

export function LearnedReviewIntroDialog({
  open,
  onClose,
  onExited,
  onStart,
}: {
  open: boolean;
  onClose: () => void;
  onExited?: () => void;
  onStart: () => void;
}) {
  const t = useT();
  const [step, setStep] = useState(0);

  const isLastStep = step === REVIEW_INTRO_STEP_KEYS.length - 1;

  return (
    <MobileBottomSheetShell
      open={open}
      onClose={onClose}
      onExited={onExited}
      presentation="centered-dialog"
      title={t("home.learnedReviewIntro.title")}
      panelLabel={t("home.learnedReviewIntro.title")}
      panelClassName="min-h-[min(22rem,calc(100dvh-2rem))] bg-[#168bd2] text-white"
      tone="brand"
      visual={null}
      showProtrusionCircle={false}
      showPanelDecoration={false}
      centeredDialogOffsetY={0}
      contentClassName="px-6 pb-6"
      titleClassName="text-white"
      closeIconClassName="stroke-[4]"
    >
      <div className="flex min-h-0 flex-1 flex-col text-center text-white" data-learned-review-intro-step={step + 1}>
        <div className="flex shrink-0 justify-center gap-2" aria-hidden="true">
          {REVIEW_INTRO_STEP_KEYS.map((key, index) => (
            <span
              key={key}
              className={cn(
                "h-2 rounded-full transition-all",
                index === step ? "w-9 bg-white" : "w-2 bg-white/40",
              )}
            />
          ))}
        </div>

        <p className="flex min-h-0 flex-1 items-center justify-center text-center text-2xl font-semibold leading-7">
          {t(REVIEW_INTRO_STEP_KEYS[step])}
        </p>

        <div className="flex shrink-0 items-center gap-3 pt-4">
          <button
            type="button"
            data-testid={isLastStep ? "learned-review-intro-start" : "learned-review-intro-continue"}
            onClick={() => {
              if (isLastStep) {
                onStart();
                return;
              }
              if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
                try {
                  navigator.vibrate(18);
                } catch {
                  // Haptic feedback is optional and must not block the tutorial.
                }
              }
              setStep((current) => Math.min(REVIEW_INTRO_STEP_KEYS.length - 1, current + 1));
            }}
            className="min-h-12 w-full flex-1 rounded-lg bg-white px-5 text-lg font-bold text-[#12639a] transition-transform active:scale-[0.98]"
          >
            {t(isLastStep ? "home.learnedReviewIntro.start" : "home.learnedReviewIntro.continue")}
          </button>
        </div>
      </div>
    </MobileBottomSheetShell>
  );
}
