"use client";

import { GraduationCap } from "lucide-react";
import { MobileBottomSheetShell } from "@/components/mobile-bottom-sheet-shell";
import { MobileCardAddActionButtons } from "@/app/components/mobile-card-add-action-buttons";
import { useT } from "@/i18n/locale-provider";
import { cn } from "@/lib/utils";

interface MobileLockedActionSheetProps {
  isOpen: boolean;
  onClose: () => void;
  onExited?: () => void;
  variant: "active" | "learned";
  onOpenDraw: () => void;
  onOpenCreate: () => void;
  onOpenGroups: () => void;
  onStartLearning: () => void;
  canStartLearning: boolean;
}

export function MobileLockedActionSheet({
  isOpen,
  onClose,
  onExited,
  variant,
  onOpenDraw,
  onOpenCreate,
  onOpenGroups,
  onStartLearning,
  canStartLearning,
}: MobileLockedActionSheetProps) {
  const t = useT();
  const isActive = variant === "active";

  return (
    <MobileBottomSheetShell
      open={isOpen}
      onClose={onClose}
      onExited={onExited}
      presentation="centered-dialog"
      title={t(isActive ? "home.mobile.noActiveCardsTitle" : "home.mobile.noLearnedCardsTitle")}
      panelLabel={t(isActive ? "home.mobile.noActiveCardsTitle" : "home.mobile.noLearnedCardsTitle")}
      panelClassName="bg-[#191919] text-white"
      tone={isActive ? "learn" : "learned"}
      visual={null}
      showProtrusionCircle={false}
      showPanelDecoration={false}
      centeredDialogOffsetY={isActive ? 15 : 0}
      contentClassName="px-5 pb-5"
    >
      <div className="flex shrink-0 flex-col items-center justify-start text-center">
        <p className={cn(isActive ? "text-lg leading-7" : "text-base leading-7", "text-white/75")}>
          {t(isActive ? "home.mobile.noActiveCardsDescription" : "home.mobile.noLearnedCardsDescription")}
        </p>
      </div>

      <div className={cn("grid", isActive ? "mt-6 gap-2" : "mt-6 gap-4")}>
        {isActive ? (
          <MobileCardAddActionButtons
            onOpenDraw={onOpenDraw}
            onOpenCreate={onOpenCreate}
            onOpenGroups={onOpenGroups}
          />
        ) : (
          <div className={cn(
            "mobile-primary-action-depth mobile-primary-action-depth--emerald rounded-xl",
            !canStartLearning && "mobile-primary-action-depth--locked",
          )}>
            <button
              type="button"
              disabled={!canStartLearning}
              onClick={onStartLearning}
              className="flex h-14 w-full items-center justify-center gap-2 rounded-xl border-0 bg-action-learn text-base font-bold text-white transition-colors hover:bg-action-learn-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-action-learn disabled:opacity-100"
            >
              <GraduationCap className="size-5" aria-hidden="true" />
              {t("home.mobile.startLearning")}
            </button>
          </div>
        )}
      </div>
      {isActive ? <div aria-hidden="true" className="h-[30px] shrink-0" data-locked-active-sheet-height-extension /> : null}
    </MobileBottomSheetShell>
  );
}
