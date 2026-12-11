import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "@/i18n/locale-provider";
import { MobileLanguageBottomSheet } from "@/app/components/mobile-language-bottom-sheet";
import { vibrate } from "@/lib/vibration";

vi.mock("@/lib/vibration", () => ({
  vibrate: vi.fn(),
}));

describe("MobileLanguageBottomSheet", () => {
  beforeEach(() => vi.clearAllMocks());

  it("selects a language and requests sheet closure exactly once", async () => {
    const onClose = vi.fn();
    const onSelect = vi.fn();

    render(
      <LocaleProvider initialLocale="en">
        <MobileLanguageBottomSheet
          isOpen
          onClose={onClose}
          options={[{ code: "en", count: 1 }, { code: "tr", count: 0 }]}
          selectedLanguage="en"
          onSelect={onSelect}
          optionStyle="navbar"
          showCounts={false}
        />
      </LocaleProvider>,
    );

    const turkishOption = (await screen.findAllByRole("button"))
      .find((button) => button.querySelector('img[src="/flags/language/tr.webp"]'));
    expect(turkishOption).toBeDefined();
    fireEvent.click(turkishOption!);

    expect(onSelect).toHaveBeenCalledExactlyOnceWith("tr");
    expect(onClose).toHaveBeenCalledExactlyOnceWith();
  });

  it("uses the navbar language option treatment for the mobile shared menus", async () => {
    render(
      <LocaleProvider initialLocale="en">
        <MobileLanguageBottomSheet
          isOpen
          onClose={vi.fn()}
          options={[{ code: "en", count: 1 }, { code: "tr", count: 0 }]}
          selectedLanguage="en"
          onSelect={vi.fn()}
          optionStyle="navbar"
          showCounts={false}
          tutorialLayer="custom-card"
        />
      </LocaleProvider>,
    );

    const selected = await screen.findByRole("button", { name: /English/i });
    expect(selected).toHaveClass("min-h-36");
    expect(selected).toHaveClass("text-center");
    expect(selected.querySelector("[data-testid='language-flag-outline']")).toBeNull();
    expect(selected.querySelector("svg")).toBeNull();
    expect(selected).toHaveTextContent("English");

    const selectedText = selected.querySelector("span.min-h-8");
    expect(selectedText).toHaveClass("text-base");
    expect(selectedText).toHaveClass("text-brand-foreground");
    expect(selected.querySelector("[style*='filter']")).toHaveStyle({ filter: "brightness(0) invert(1)" });

    const unselected = await screen.findByRole("button", { name: /Türkçe/i });
    expect(unselected.querySelector("span.min-h-8")).toHaveClass("text-base", "font-semibold");
    expect(unselected.querySelector("[style*='filter']")).toBeNull();
    expect(document.querySelector("[data-tutorial-layer='custom-card']")).toBeInTheDocument();
  });

  it("uses a single firm vibration when an opted-in language option is selected", async () => {
    render(
      <LocaleProvider initialLocale="en">
        <MobileLanguageBottomSheet
          isOpen
          onClose={vi.fn()}
          options={[{ code: "en", count: 1 }, { code: "tr", count: 0 }]}
          selectedLanguage="en"
          onSelect={vi.fn()}
          optionStyle="navbar"
          showCounts={false}
          tapVibration="firm"
        />
      </LocaleProvider>,
    );

    const option = await screen.findByRole("button", { name: /Türkçe/i });
    fireEvent.click(option);

    expect(vibrate).toHaveBeenCalledExactlyOnceWith("firm-tap");
    expect(option).toHaveAttribute("data-no-tap-vibrate", "");
  });
});
