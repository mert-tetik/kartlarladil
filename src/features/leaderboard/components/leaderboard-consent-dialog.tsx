"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { SuperWaterText } from "@/components/super-water-text";
import { Button } from "@/components/ui/button";
import { useLocale, useT } from "@/i18n/locale-provider";
import { canUseSuperWater, formatSuperWaterText } from "@/lib/super-water";
import { cn } from "@/lib/utils";
import { useAppMessage } from "@/components/app-message-provider";

export function LeaderboardConsentDialog({
  open,
  busy,
  error,
  onClose,
  onConfirm,
  sourceRect = null,
}: {
  open: boolean;
  busy: boolean;
  error?: string;
  onClose: () => void;
  onConfirm: () => void;
  sourceRect?: DOMRect | null;
}) {
  const { locale } = useLocale();
  const t = useT();
  const { showMessage } = useAppMessage();
  const phase = open ? "open" : "closed";
  const [hasOpened, setHasOpened] = useState(open);
  const transformOrigin = sourceRect
    ? `${sourceRect.left + sourceRect.width / 2}px ${sourceRect.top + sourceRect.height / 2}px`
    : "50% 50%";

  useEffect(() => {
    if (error) {
      showMessage(t("leaderboard.loadFailed"), "error");
    }
  }, [error, showMessage, t]);

  useEffect(() => {
    if (!open) return;

    const frame = window.requestAnimationFrame(() => setHasOpened(true));
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  return (
    <div
      className={cn(
        "fixed inset-0 z-[75] flex items-center justify-center p-4",
        open && hasOpened && "leaderboard-consent-overlay",
        open && !hasOpened && "leaderboard-consent-overlay--preparing",
        !open && hasOpened && "leaderboard-consent-overlay--closing",
        !hasOpened && "invisible pointer-events-none",
        open && hasOpened ? "pointer-events-auto" : "pointer-events-none",
        hasOpened ? "bg-black/55" : "bg-black/0",
      )}
      style={{ transformOrigin }}
      aria-hidden={phase !== "open"}
    >
      <div
        key={phase}
        role="dialog"
        aria-modal="true"
        aria-labelledby="leaderboard-consent-title"
        className="leaderboard-consent-overlay__item w-full max-w-md rounded-3xl border border-brand-foreground/25 bg-brand p-6 text-brand-foreground shadow-sm"
      >
        <h2
          id="leaderboard-consent-title"
          className={`text-xl font-semibold text-brand-foreground ${canUseSuperWater(locale) ? "font-super-water" : ""}`}
        >
          {formatSuperWaterText(locale, t("leaderboard.allowTitle"))}
        </h2>
        <p className="mt-2 text-sm leading-6 text-brand-foreground">
          {t("leaderboard.allowDescription")}
        </p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-end">
          <Button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="rounded-full bg-white text-brand transition-colors hover:bg-white/90"
          >
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
            {busy ? (
              <SuperWaterText>{t("common.loading")}</SuperWaterText>
            ) : (
              <SuperWaterText>{t("leaderboard.allowConfirm")}</SuperWaterText>
            )}
          </Button>
          <Button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-full bg-red-500 text-white hover:bg-red-600"
          >
            {t("leaderboard.allowCancel")}
          </Button>
        </div>
      </div>
    </div>
  );
}
