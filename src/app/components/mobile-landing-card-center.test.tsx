import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MobileLandingCardCenter } from "@/app/components/mobile-landing-card-center";
import { VOCABULARY_CARDS } from "@/data/cards";
import { AuthSessionProvider } from "@/features/auth/auth-client";
import { LOCALE_CODES } from "@/i18n/config";
import { DICTIONARIES, translate } from "@/i18n/dictionaries";
import { LocaleProvider } from "@/i18n/locale-provider";

const trackAnalyticsEventMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/analytics-events", () => ({
  trackAnalyticsEvent: trackAnalyticsEventMock,
}));

vi.mock("@/app/components/mobile-card-podium-overlay", () => ({
  MobileCardPodiumOverlay: () => null,
}));

const card = VOCABULARY_CARDS.find((item) => item.language === "en")!;
const activeCards = [{
  card,
  inventory: {
    cardId: card.id,
    status: "active" as const,
    correctCount: 0,
    addedAt: "2026-07-20T00:00:00.000Z",
  },
}];
const learnedCard = VOCABULARY_CARDS.find((item) => item.language === "en" && item.id !== card.id)!;
const learnedCards = [{
  card: learnedCard,
  inventory: {
    cardId: learnedCard.id,
    status: "learned" as const,
    correctCount: 8,
    addedAt: "2026-07-21T00:00:00.000Z",
  },
}];

describe("MobileLandingCardCenter", () => {
  beforeEach(() => {
    trackAnalyticsEventMock.mockClear();
  });

  it("shows the tutorial card-add actions when the selected language has no cards", () => {
    render(
      <AuthSessionProvider user={null}>
        <LocaleProvider initialLocale="tr">
          <MobileLandingCardCenter
            activeCards={[]}
            learnedCards={[]}
            selectedLanguage="en"
            status="all"
            isOpen
            isLanguageInventoryReady
            onStatusChange={vi.fn()}
            onOpenChange={vi.fn()}
            onOpenDraw={vi.fn()}
            onOpenImageTranslate={vi.fn()}
            onOpenCreate={vi.fn()}
            onOpenGroups={vi.fn()}
            showEmptyDeckPointer={false}
          />
        </LocaleProvider>
      </AuthSessionProvider>,
    );

    expect(screen.getByRole("group", { name: "İlk kelime kartını koleksiyonuna ekle" })).toBeVisible();
    expect(document.querySelectorAll("[data-empty-language-action]")).toHaveLength(3);
    expect(screen.getByRole("button", { name: "Kelime gruplarından topluca ekle" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Koleksiyonuna kelime ekle" })).toHaveClass("text-2xl", "font-super-water", "text-white");
    expect(screen.getByText("İngilizce dilinde hiç kelimeniz yok.")).toBeVisible();
    expect(screen.getByText("İngilizce dilinde hiç kelimeniz yok.")).toHaveClass("text-lg", "text-white");
    for (const button of document.querySelectorAll("[data-empty-language-action]")) {
      expect(button.querySelector("span")).toHaveClass("text-xl", "font-super-water");
    }
  });

  it("keeps the empty message when only the selected status filter has no cards", () => {
    render(
      <AuthSessionProvider user={null}>
        <LocaleProvider initialLocale="tr">
          <MobileLandingCardCenter
            activeCards={[]}
            learnedCards={learnedCards}
            selectedLanguage="en"
            status="active"
            isOpen
            isLanguageInventoryReady
            onStatusChange={vi.fn()}
            onOpenChange={vi.fn()}
            onOpenDraw={vi.fn()}
            onOpenImageTranslate={vi.fn()}
            onOpenCreate={vi.fn()}
            onOpenGroups={vi.fn()}
            showEmptyDeckPointer={false}
          />
        </LocaleProvider>
      </AuthSessionProvider>,
    );

    expect(screen.getByText("İngilizce dilinde hiç kelimeniz yok.")).toBeVisible();
    expect(screen.queryByRole("group", { name: "İlk kelime kartını koleksiyonuna ekle" })).not.toBeInTheDocument();
  });

  it("explains how to start learning when the learned filter is empty but active cards exist", () => {
    render(
      <AuthSessionProvider user={null}>
        <LocaleProvider initialLocale="tr">
          <MobileLandingCardCenter
            activeCards={activeCards}
            learnedCards={[]}
            selectedLanguage="en"
            status="learned"
            isOpen
            isLanguageInventoryReady
            onStatusChange={vi.fn()}
            onOpenChange={vi.fn()}
            onOpenDraw={vi.fn()}
            onOpenImageTranslate={vi.fn()}
            onOpenCreate={vi.fn()}
            onOpenGroups={vi.fn()}
            showEmptyDeckPointer={false}
          />
        </LocaleProvider>
      </AuthSessionProvider>,
    );

    expect(screen.getByText("İngilizce dilinde hiç öğrenilen kelimeniz yok.")).toBeVisible();
    expect(screen.getByText("Öğrenmeye başla butonuyla kelimelerinizi öğrenin.")).toBeVisible();
    expect(screen.queryByText("İngilizce dilinde hiç kelimeniz yok.")).not.toBeInTheDocument();
  });

  it("opens the matching card-add action from each empty-language button", () => {
    const onOpenDraw = vi.fn();
    const onOpenCreate = vi.fn();
    const onOpenGroups = vi.fn();

    render(
      <AuthSessionProvider user={null}>
        <LocaleProvider initialLocale="tr">
          <MobileLandingCardCenter
            activeCards={[]}
            learnedCards={[]}
            selectedLanguage="en"
            status="all"
            isOpen
            isLanguageInventoryReady
            onStatusChange={vi.fn()}
            onOpenChange={vi.fn()}
            onOpenDraw={onOpenDraw}
            onOpenImageTranslate={vi.fn()}
            onOpenCreate={onOpenCreate}
            onOpenGroups={onOpenGroups}
            showEmptyDeckPointer={false}
          />
        </LocaleProvider>
      </AuthSessionProvider>,
    );

    fireEvent.click(document.querySelector('[data-empty-language-action="random"]')!);
    fireEvent.click(document.querySelector('[data-empty-language-action="custom"]')!);
    fireEvent.click(document.querySelector('[data-empty-language-action="groups"]')!);

    expect(onOpenDraw).toHaveBeenCalledOnce();
    expect(onOpenCreate).toHaveBeenCalledOnce();
    expect(onOpenGroups).toHaveBeenCalledOnce();
  });

  it("does not offer card-add actions before the language inventory is ready", () => {
    render(
      <AuthSessionProvider user={null}>
        <LocaleProvider initialLocale="tr">
          <MobileLandingCardCenter
            activeCards={[]}
            learnedCards={[]}
            selectedLanguage="en"
            status="all"
            isOpen
            isLanguageInventoryReady={false}
            onStatusChange={vi.fn()}
            onOpenChange={vi.fn()}
            onOpenDraw={vi.fn()}
            onOpenImageTranslate={vi.fn()}
            onOpenCreate={vi.fn()}
            onOpenGroups={vi.fn()}
            showEmptyDeckPointer={false}
          />
        </LocaleProvider>
      </AuthSessionProvider>,
    );

    expect(screen.getByText("İngilizce dilinde hiç kelimeniz yok.")).toBeVisible();
    expect(document.querySelector("[data-mobile-empty-language-actions]")).not.toBeInTheDocument();
  });

  it.each(LOCALE_CODES)("provides the empty message translation for %s", (locale) => {
    const key = "home.mobile.noWordsInLanguage";
    const titleKey = "home.mobile.emptyLanguageActions.title";
    const noLearnedWordsKey = "home.mobile.noLearnedWordsInLanguage";
    const noLearnedWordsDescriptionKey = "home.mobile.noLearnedWordsInLanguageDescription";

    expect(DICTIONARIES[locale][key]).toContain("{language}");
    expect(translate(locale, key, { language: "English" })).not.toContain("{language}");
    expect(DICTIONARIES[locale][titleKey]).toBeTruthy();
    expect(DICTIONARIES[locale][noLearnedWordsKey]).toContain("{language}");
    expect(translate(locale, noLearnedWordsKey, { language: "English" })).not.toContain("{language}");
    expect(DICTIONARIES[locale][noLearnedWordsDescriptionKey]).toBeTruthy();
  });

  it("keeps filters directly below the mobile navbar while the landing dashboard scrolls", () => {
    render(
      <AuthSessionProvider user={null}>
        <LocaleProvider initialLocale="tr">
          <MobileLandingCardCenter
            activeCards={activeCards}
            learnedCards={[]}
            selectedLanguage="en"
            status="all"
            isOpen
            isLanguageInventoryReady
            onStatusChange={vi.fn()}
            onOpenChange={vi.fn()}
            onOpenDraw={vi.fn()}
            onOpenImageTranslate={vi.fn()}
            onOpenCreate={vi.fn()}
            onOpenGroups={vi.fn()}
            showEmptyDeckPointer={false}
          />
        </LocaleProvider>
      </AuthSessionProvider>,
    );

    const filters = document.querySelector<HTMLElement>("[data-mobile-card-filters]");

    if (!filters) {
      throw new Error("Mobile card filters were not rendered.");
    }

    expect(filters).toHaveClass("sticky", "top-[-0.875rem]");
    expect(filters).not.toHaveClass("fixed");
  });

  it("shows one grid item for each card in the active and learned collections", () => {
    render(
      <AuthSessionProvider user={null}>
        <LocaleProvider initialLocale="tr">
          <MobileLandingCardCenter
            activeCards={activeCards}
            learnedCards={learnedCards}
            selectedLanguage="en"
            status="all"
            isOpen
            isLanguageInventoryReady
            onStatusChange={vi.fn()}
            onOpenChange={vi.fn()}
            onOpenDraw={vi.fn()}
            onOpenImageTranslate={vi.fn()}
            onOpenCreate={vi.fn()}
            onOpenGroups={vi.fn()}
            showEmptyDeckPointer={false}
          />
        </LocaleProvider>
      </AuthSessionProvider>,
    );

    const visibleCards = Array.from(document.querySelectorAll<HTMLElement>("[data-mobile-vocabulary-card]"));
    expect(visibleCards).toHaveLength(2);
    expect(visibleCards.map((item) => item.getAttribute("aria-label"))).toEqual(
      expect.arrayContaining([card.term, learnedCard.term]),
    );
  });

  it("records when the landing review screen is opened", () => {
    render(
      <AuthSessionProvider user={null}>
        <LocaleProvider initialLocale="tr">
          <MobileLandingCardCenter
            activeCards={activeCards}
            learnedCards={learnedCards}
            selectedLanguage="en"
            status="all"
            isOpen
            isLanguageInventoryReady
            onStatusChange={vi.fn()}
            onOpenChange={vi.fn()}
            onOpenDraw={vi.fn()}
            onOpenImageTranslate={vi.fn()}
            onOpenCreate={vi.fn()}
            onOpenGroups={vi.fn()}
            showEmptyDeckPointer={false}
          />
        </LocaleProvider>
      </AuthSessionProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: translate("tr", "cards.review") }));

    expect(trackAnalyticsEventMock).toHaveBeenCalledWith("landing_review_opened");
  });

  it("records each landing card podium opening", () => {
    render(
      <AuthSessionProvider user={null}>
        <LocaleProvider initialLocale="tr">
          <MobileLandingCardCenter
            activeCards={activeCards}
            learnedCards={learnedCards}
            selectedLanguage="en"
            status="all"
            isOpen
            isLanguageInventoryReady
            onStatusChange={vi.fn()}
            onOpenChange={vi.fn()}
            onOpenDraw={vi.fn()}
            onOpenImageTranslate={vi.fn()}
            onOpenCreate={vi.fn()}
            onOpenGroups={vi.fn()}
            showEmptyDeckPointer={false}
          />
        </LocaleProvider>
      </AuthSessionProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: card.term }));

    expect(trackAnalyticsEventMock).toHaveBeenCalledWith("landing_card_podium_opened");
  });
});
