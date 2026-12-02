import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AiPracticeTierSelection } from "@/features/ai-practice/components/ai-practice-tier-selection";
import { LocaleProvider } from "@/i18n/locale-provider";
import { vibrate } from "@/lib/vibration";

vi.mock("@/lib/vibration", () => ({ vibrate: vi.fn() }));

describe("AiPracticeTierSelection", () => {
  it("shows only A1, B1, and C1 as full-width single-column choices", () => {
    render(
      <LocaleProvider initialLocale="tr">
        <AiPracticeTierSelection language="en" characterId="clara" />
      </LocaleProvider>,
    );

    const tierList = document.querySelector("[data-ai-practice-tier-list]");
    const tierContent = document.querySelector("[data-ai-practice-tier-content]");
    const links = screen.getAllByRole("link");

    expect(tierList).toHaveClass("grid-cols-1");
    expect(tierContent).toHaveClass("-translate-y-5");
    expect(links).toHaveLength(3);
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/ai-practice/en/clara?tier=A1",
      "/ai-practice/en/clara?tier=B1",
      "/ai-practice/en/clara?tier=C1",
    ]);
  });

  it("renders the tier and tier label in enlarged Super Water text where supported", () => {
    render(
      <LocaleProvider initialLocale="tr">
        <AiPracticeTierSelection language="en" characterId="clara" />
      </LocaleProvider>,
    );

    const firstTierLink = screen.getAllByRole("link")[0];

    expect(screen.getByText("A1")).toHaveClass("text-4xl", "font-super-water");
    expect(screen.getByText("Temel")).toHaveClass(
      "ml-auto",
      "text-right",
      "text-[clamp(1.5rem,6vw,1.875rem)]",
      "font-super-water",
    );
    expect(firstTierLink).toHaveClass("items-center", "gap-3", "min-h-28");
    expect(firstTierLink.querySelector("svg")).toHaveClass("size-14", "shrink-0");
  });

  it("plays a firm phone vibration when a practice level is selected", () => {
    render(
      <LocaleProvider initialLocale="tr">
        <AiPracticeTierSelection language="en" characterId="clara" />
      </LocaleProvider>,
    );

    fireEvent.click(screen.getAllByRole("link")[0]);

    expect(vibrate).toHaveBeenCalledWith("firm-tap");
  });
});
