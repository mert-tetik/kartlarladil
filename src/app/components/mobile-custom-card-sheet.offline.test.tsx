import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode, Ref } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MobileCustomCardSheet } from "@/app/components/mobile-custom-card-sheet";
import { LocaleProvider } from "@/i18n/locale-provider";
import { translate } from "@/i18n/dictionaries";
import { activateViteOfflineRuntime, setViteNetworkOnline } from "@/lib/vite-offline-runtime";
import type { VocabularyCard } from "@/types/domain";

const mocks = vi.hoisted(() => ({
  showMessage: vi.fn(),
  generateCardRequest: vi.fn(),
  findCustomCardMatch: vi.fn(),
  createCustomCard: vi.fn(),
  addCard: vi.fn(),
  listLocalCards: vi.fn(() => []),
}));

vi.mock("@/components/app-message-provider", () => ({
  useAppMessage: () => ({ showMessage: mocks.showMessage }),
}));

vi.mock("@/components/mobile-bottom-sheet-shell", () => ({
  MobileBottomSheetShell: ({
    open,
    children,
    contentRef,
    tutorialLayer,
  }: {
    open: boolean;
    children: ReactNode;
    contentRef?: Ref<HTMLDivElement>;
    tutorialLayer?: string;
  }) => open ? (
    <div ref={contentRef} data-tutorial-layer={tutorialLayer}>{children}</div>
  ) : null,
}));

vi.mock("@/app/components/custom-card-direction-toggle", () => ({
  CustomCardDirectionToggle: () => <div />,
}));

vi.mock("@/app/components/mobile-custom-card-language-picker", () => ({
  MobileCustomCardLanguagePicker: () => <div />,
  usesNonLatinWritingSystem: () => false,
}));

vi.mock("@/features/cards/components/vocabulary-card-view", () => ({
  VocabularyCardView: () => <div data-vocabulary-card-preview />,
}));

vi.mock("@/features/cards/components/card-grammar-details-overlay", () => ({
  CardGrammarDetailsButton: () => <button type="button">Grammar details</button>,
  CardGrammarDetailsOverlay: () => null,
}));

vi.mock("@/features/cards/card-repository", () => ({
  localCardRepository: { list: mocks.listLocalCards },
}));

vi.mock("@/features/cards/custom-card-matching", () => ({
  findCustomCardMatch: mocks.findCustomCardMatch,
}));

vi.mock("@/features/cards/create-card-client", () => ({
  generateCardRequest: mocks.generateCardRequest,
}));

vi.mock("@/features/inventory/inventory-store", () => ({
  InventoryActionError: class InventoryActionError extends Error {},
  useInventoryStore: (selector: (state: Record<string, unknown>) => unknown) => selector({
    createCustomCard: mocks.createCustomCard,
    addCard: mocks.addCard,
    cards: [],
    activeCardLimit: null,
  }),
}));

vi.mock("@/features/tutorial/use-tutorial-card-close-guidance", () => ({
  useTutorialCardCloseGuidance: () => false,
}));

describe("MobileCustomCardSheet offline behavior", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    activateViteOfflineRuntime();
    setViteNetworkOnline(false);
    vi.stubGlobal("ResizeObserver", class {
      observe() {}
      disconnect() {}
    });
  });

  it("uses the localized translation error and never requests AI for a term absent from the local catalogue", async () => {
    const user = userEvent.setup();
    render(
      <LocaleProvider initialLocale="tr">
        <MobileCustomCardSheet open landingLanguage="en" onClose={vi.fn()} />
      </LocaleProvider>,
    );

    await user.type(screen.getByRole("textbox"), "zorbify");
    await user.click(screen.getByRole("button", { name: /kart olustur/i }));

    await waitFor(() => expect(mocks.showMessage).toHaveBeenCalledWith(
      translate("tr", "offline.translationRequired"),
      "error",
    ));
    expect(mocks.listLocalCards).toHaveBeenCalledWith({ language: "en" });
    expect(mocks.generateCardRequest).not.toHaveBeenCalled();
    expect(mocks.createCustomCard).not.toHaveBeenCalled();
  });

  it("uses the translation error if connectivity drops while card generation is in flight", async () => {
    const user = userEvent.setup();
    mocks.findCustomCardMatch.mockReturnValue(null);
    mocks.generateCardRequest.mockImplementation(async () => {
      setViteNetworkOnline(false);
      throw new TypeError("Failed to fetch");
    });
    setViteNetworkOnline(true);

    render(
      <LocaleProvider initialLocale="tr">
        <MobileCustomCardSheet open landingLanguage="en" onClose={vi.fn()} />
      </LocaleProvider>,
    );

    await user.type(screen.getByRole("textbox"), "zorbify");
    await user.click(screen.getByRole("button", { name: /kart olustur/i }));

    await waitFor(() => expect(mocks.showMessage).toHaveBeenCalledWith(
      translate("tr", "offline.translationRequired"),
      "error",
    ));
    expect(mocks.generateCardRequest).toHaveBeenCalledOnce();
  });

  it("adds a locally matched catalogue card while offline without calling AI", async () => {
    const user = userEvent.setup();
    const localCard = {
      id: "en:offline-known-card",
      sourceKey: "en:offline-known-card",
      language: "en",
      tier: "A1",
      termKind: "word",
      term: "house",
      translation: "ev",
      translations: { tr: "ev", en: "house" },
    } as VocabularyCard;
    mocks.findCustomCardMatch.mockReturnValue(localCard);
    mocks.addCard.mockResolvedValue({ ok: true, firstCardAdded: true });

    render(
      <LocaleProvider initialLocale="tr">
        <MobileCustomCardSheet open landingLanguage="en" onClose={vi.fn()} />
      </LocaleProvider>,
    );

    await user.type(screen.getByRole("textbox"), "house");
    await user.click(screen.getByRole("button", { name: /kart olustur/i }));

    await waitFor(() => expect(document.querySelector("[data-vocabulary-card-preview]")).toBeInTheDocument());
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /desteye ekle/i })).toBeEnabled();
    }, { timeout: 5_000 });
    await user.click(screen.getByRole("button", { name: /desteye ekle/i }));

    expect(mocks.findCustomCardMatch).toHaveBeenCalledWith(expect.objectContaining({ term: "house" }));
    expect(mocks.addCard).toHaveBeenCalledWith(localCard.sourceKey);
    expect(mocks.generateCardRequest).not.toHaveBeenCalled();
    expect(mocks.createCustomCard).not.toHaveBeenCalled();
  });
});
