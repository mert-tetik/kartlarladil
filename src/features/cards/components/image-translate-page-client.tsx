"use client";

import { useRouter } from "next/navigation";
import { MobileImageTextTranslateOverlay } from "@/app/components/mobile-image-text-translate-overlay";
import { useAuthSession } from "@/features/auth/auth-client";
import type { LanguageCode } from "@/types/domain";

export function ImageTranslatePageClient() {
  const router = useRouter();
  const { user } = useAuthSession();
  const targetLanguage = (user?.profile.preferredLanguageCode ?? "en") as LanguageCode;

  return (
    <MobileImageTextTranslateOverlay
      open
      targetLanguage={targetLanguage}
      onClose={() => router.replace("/")}
    />
  );
}
