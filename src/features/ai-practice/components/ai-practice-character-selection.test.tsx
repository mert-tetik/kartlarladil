import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LANDING_CARD_LANGUAGE_KEY } from "@/app/components/landing-card-language";
import { AiPracticeCharacterSelection } from "@/features/ai-practice/components/ai-practice-character-selection";
import { getAiPracticeCharacters } from "@/features/ai-practice/ai-practice-data";
import { getAiPracticeScenarios } from "@/features/ai-practice/ai-practice-scenarios";
import { LocaleProvider } from "@/i18n/locale-provider";
import { vibrate } from "@/lib/vibration";

const subscriptionState = vi.hoisted(() => ({
  effectivePlan: null as "free" | "basic" | "pro" | null,
}));

vi.mock("@/features/subscriptions/subscription-client", () => ({
  useSubscription: () => ({
    entitlements: subscriptionState.effectivePlan
      ? { effectivePlan: subscriptionState.effectivePlan }
      : null,
  }),
}));

vi.mock("@/features/subscriptions/components/upgrade-dialog", () => ({
  UpgradeDialog: ({ open, errorCode }: { open: boolean; errorCode: string | null }) => (
    open ? <div role="dialog" data-upgrade-error-code={errorCode} /> : null
  ),
}));

vi.mock("@/lib/vibration", () => ({ vibrate: vi.fn() }));

const defaultMatchMedia = window.matchMedia;

describe("AiPracticeCharacterSelection", () => {
  beforeEach(() => {
    subscriptionState.effectivePlan = null;
    vi.clearAllMocks();
  });

  afterEach(() => {
    window.localStorage.clear();
    window.matchMedia = defaultMatchMedia;
  });

  it("renders its character list inside the mobile viewport container", () => {
    render(
      <LocaleProvider initialLocale="en">
        <AiPracticeCharacterSelection language="en" locale="en" tier="A1" />
      </LocaleProvider>,
    );

    const container = document.querySelector("[data-ai-practice-character-container]");
    const list = document.querySelector("[data-ai-practice-character-list]");

    expect(container).toHaveClass("max-lg:flex-1", "max-lg:h-full");
    expect(list).toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(getAiPracticeCharacters().length);
  });

  it("plays a firm phone vibration when a character is selected", () => {
    render(
      <LocaleProvider initialLocale="en">
        <AiPracticeCharacterSelection language="en" locale="en" tier="A1" />
      </LocaleProvider>,
    );

    fireEvent.click(screen.getByRole("link", { name: /clara/i }));

    expect(vibrate).toHaveBeenCalledWith("firm-tap");
  });

  it("gives the language and practice-mode controls matching taller touch targets", () => {
    render(
      <LocaleProvider initialLocale="en">
        <AiPracticeCharacterSelection language="en" locale="en" tier="A1" />
      </LocaleProvider>,
    );

    const languageButton = document.querySelector("[data-ai-practice-language-button]");
    const modeSwitch = document.querySelector("[data-ai-practice-mode-switch]");
    const modeButtons = modeSwitch?.querySelectorAll("button");

    expect(languageButton).toHaveClass("h-14");
    expect(modeSwitch).toHaveClass("h-14");
    expect(modeButtons).toHaveLength(2);
    modeButtons?.forEach((button) => expect(button).toHaveClass("h-full"));
  });

  it("uses each character's darkened chat background behind the selection portrait", () => {
    render(
      <LocaleProvider initialLocale="en">
        <AiPracticeCharacterSelection language="en" locale="en" tier="A1" />
      </LocaleProvider>,
    );

    const claraBackground = screen.getByRole("link", { name: /clara/i }).querySelector("[style]");
    const noraBackground = screen.getByRole("link", { name: /nora/i }).querySelector("[style]");
    const leoBackground = screen.getByRole("link", { name: /leo/i }).querySelector("[style]");

    expect(claraBackground?.getAttribute("style")).toContain("gentle-companion.jpg");
    expect(noraBackground?.getAttribute("style")).toContain("study-buddy.jpg");
    expect(leoBackground?.getAttribute("style")).toContain("sleepy-student.webp");
  });

  it("uses the landing card language when the mobile character selection first opens", async () => {
    window.localStorage.setItem(LANDING_CARD_LANGUAGE_KEY, "es");
    window.matchMedia = () => ({ matches: true }) as MediaQueryList;

    render(
      <LocaleProvider initialLocale="en">
        <AiPracticeCharacterSelection language="en" locale="en" tier="A1" />
      </LocaleProvider>,
    );

    await waitFor(() => {
      expect(document.querySelector("[data-ai-practice-language-button]")).toHaveTextContent("Spanish");
    });
    expect(document.querySelector("[data-ai-practice-language-button]")).not.toHaveTextContent("Card Language");
  });

  it("keeps an explicitly selected language instead of restoring the stale landing language", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(LANDING_CARD_LANGUAGE_KEY, "es");
    window.matchMedia = () => ({ matches: true }) as MediaQueryList;

    const view = render(
      <LocaleProvider initialLocale="en">
        <AiPracticeCharacterSelection language="en" locale="en" tier="A1" />
      </LocaleProvider>,
    );

    const languageButton = document.querySelector<HTMLButtonElement>("[data-ai-practice-language-button]");
    await waitFor(() => expect(languageButton).toHaveTextContent("Spanish"));
    await user.click(languageButton!);
    await user.click(await screen.findByText("Deutsch"));

    expect(window.localStorage.getItem(LANDING_CARD_LANGUAGE_KEY)).toBe("de");
    view.rerender(
      <LocaleProvider initialLocale="en">
        <AiPracticeCharacterSelection language="de" locale="en" tier="A1" />
      </LocaleProvider>,
    );

    await waitFor(() => expect(languageButton).toHaveTextContent("German"));
  });

  it("opens the language picker higher with a taller sheet", async () => {
    const user = userEvent.setup();

    render(
      <LocaleProvider initialLocale="en">
        <AiPracticeCharacterSelection language="en" locale="en" tier="A1" />
      </LocaleProvider>,
    );

    const languageButton = document.querySelector<HTMLButtonElement>("[data-ai-practice-language-button]");
    expect(languageButton).not.toBeNull();
    await user.click(languageButton!);

    await waitFor(() => {
      expect(document.querySelector('[data-mobile-bottom-sheet][aria-modal="true"] [data-mobile-bottom-sheet-panel]'))
        .toHaveClass("max-h-[85dvh]");
    });
  });

  it("switches to situation cards that keep their character portraits", async () => {
    const user = userEvent.setup();
    subscriptionState.effectivePlan = "basic";

    render(
      <LocaleProvider initialLocale="en">
        <AiPracticeCharacterSelection language="en" locale="en" tier="A1" />
      </LocaleProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Situations" }));

    expect(document.querySelector("[data-ai-practice-character-list]")).not.toBeInTheDocument();
    expect(document.querySelector("[data-ai-practice-scenario-list]")).toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(getAiPracticeScenarios().length);
    expect(screen.getByRole("link", { name: /Order at a restaurant/i })).toHaveAttribute(
      "href",
      expect.stringContaining("mode=scenario"),
    );
    expect(screen.getByText("With Restaurant server")).toBeInTheDocument();
    expect(screen.queryByText("Role-play")).not.toBeInTheDocument();
    expect(screen.getByText("With Random citizen")).toBeInTheDocument();
    expect(screen.getByText("With Random girl")).toBeInTheDocument();
  });

  it("keeps situation cards from navigating while subscription access is unknown", async () => {
    const user = userEvent.setup();

    render(
      <LocaleProvider initialLocale="en">
        <AiPracticeCharacterSelection language="en" locale="en" tier="A1" />
      </LocaleProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Situations" }));

    const scenarioCards = document.querySelectorAll("[data-ai-practice-scenario-list] button");
    expect(scenarioCards).toHaveLength(getAiPracticeScenarios().length);
    expect(document.querySelectorAll("[data-ai-practice-scenario-list] a")).toHaveLength(0);
  });

  it("opens the subscription restriction instead of navigating when a free user selects a situation", async () => {
    const user = userEvent.setup();
    subscriptionState.effectivePlan = "free";

    render(
      <LocaleProvider initialLocale="en">
        <AiPracticeCharacterSelection language="en" locale="en" tier="A1" />
      </LocaleProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Situations" }));
    const situationCard = screen.getByRole("button", { name: /Order at a restaurant/i });

    expect(situationCard).toHaveAttribute("aria-haspopup", "dialog");
    expect(situationCard).not.toHaveAttribute("href");
    await user.click(situationCard);

    expect(await screen.findByRole("dialog")).toHaveAttribute(
      "data-upgrade-error-code",
      "scenario_subscription_required",
    );
  });
});
