"use client";

import { ChevronLeft } from "lucide-react";
import { useT } from "@/i18n/locale-provider";

export function MobileAuthBackButton({ onClick }: { onClick: () => void }) {
  const t = useT();

  return (
    <button
      type="button"
      aria-label={t("common.back")}
      data-mobile-auth-back
      onClick={onClick}
      className="fixed left-4 top-[max(1rem,env(safe-area-inset-top))] z-[40] inline-flex size-11 items-center justify-center rounded-full text-white transition-transform active:scale-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
    >
      <ChevronLeft className="size-9" strokeWidth={3.5} aria-hidden="true" />
    </button>
  );
}
