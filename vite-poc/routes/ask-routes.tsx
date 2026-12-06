import { Navigate, useParams, useSearchParams } from "react-router";
import { useAuthSession } from "@/features/auth/auth-client";
import { isLanguageCode } from "@/data/languages";
import { AskChatPanel } from "@/features/ask/components/ask-chat-panel";
import { AuthRequiredRoute } from "./auth-required-route";
import { useLocale } from "@/i18n/locale-provider";

export function AskIndexRoute() {
  const { locale } = useLocale();
  return <Navigate replace to={`/ask/${locale}`} />;
}

export function AskLanguageRoute() {
  const { language: rawLanguage } = useParams();
  const [searchParams] = useSearchParams();
  const { locale } = useLocale();
  const { user } = useAuthSession();

  if (!rawLanguage || !isLanguageCode(rawLanguage)) {
    return <Navigate replace to={`/ask/${locale}`} />;
  }

  const initialTerm = searchParams.get("term")?.trim() ?? "";

  return (
    <AuthRequiredRoute>
      <section
        className="mx-auto h-full w-full max-w-7xl px-0 py-0 max-lg:max-w-full lg:px-8"
        data-ask-chat-page
      >
        <AskChatPanel
          contextLanguage={initialTerm ? rawLanguage : undefined}
          initialTerm={initialTerm}
          fallbackLearningLanguage={user?.profile.preferredLanguageCode ?? locale}
        />
      </section>
    </AuthRequiredRoute>
  );
}
