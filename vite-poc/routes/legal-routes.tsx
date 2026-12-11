import { LegalPage } from "@/features/legal/components/legal-page";
import { getLegalContent, LEGAL_LAST_UPDATED, type LegalSection } from "@/features/legal/content";
import { useLocale } from "@/i18n/locale-provider";

const LEGAL_COPY = {
  terms: { title: "page.terms.title", description: "page.terms.description" },
  privacy: { title: "page.privacy.title", description: "page.privacy.description" },
  refund: { title: "page.refund.title", description: "page.refund.description" },
  cookies: { title: "page.cookies.title", description: "page.cookies.description" },
  subscriptions: { title: "page.subscriptions.title", description: "page.subscriptions.description" },
} as const;

export function LegalRoute({ section }: { section: LegalSection }) {
  const { locale } = useLocale();
  const content = getLegalContent(locale, section);
  const copy = LEGAL_COPY[section];

  return (
    <LegalPage
      titleKey={copy.title}
      descriptionKey={copy.description}
      lastUpdated={LEGAL_LAST_UPDATED}
    >
      <div dangerouslySetInnerHTML={{ __html: content }} />
    </LegalPage>
  );
}
