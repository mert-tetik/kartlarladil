import { useSearchParams } from "next/navigation";
import { LearnImageReadinessGate } from "@/app/learn/components/learn-image-readiness-gate";
import { LearnQuizShell } from "@/app/learn/components/learn-quiz-shell";
import { LANGUAGES } from "@/data/languages";
import { useT } from "@/i18n/locale-provider";
import type { LanguageCode, PracticeMode } from "@/types/domain";
import { AuthRequiredRoute } from "./auth-required-route";

export function LearnRoute() {
  const searchParams = useSearchParams();
  const t = useT();
  const mode = asPracticeMode(searchParams.get("mode"));
  const language = asLanguageCode(searchParams.get("language"));

  return (
    <AuthRequiredRoute>
      <section
        className="animate-screen-pop mx-auto flex min-h-[calc(100dvh-4rem)] max-w-7xl flex-col justify-center px-4 py-10 max-lg:h-dvh max-lg:w-full max-lg:max-w-none max-lg:overflow-hidden max-lg:px-0 max-lg:py-0 lg:px-8"
        data-learn-page
        data-learn-image-readiness-gate
      >
        <LearnImageReadinessGate />
        <LearnQuizShell
          title={t("page.learn.title")}
          description={t("page.learn.description")}
          initialMode={mode}
          initialLanguage={language}
        />
      </section>
    </AuthRequiredRoute>
  );
}

function asPracticeMode(value: string | null): PracticeMode | null {
  return value === "active" || value === "learned" ? value : null;
}

function asLanguageCode(value: string | null): LanguageCode | null {
  if (!value) return null;
  return LANGUAGES.find((language) => language.code === value)?.code ?? null;
}
