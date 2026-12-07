import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PostPracticeTutorial } from "./post-practice-tutorial";

const TUTORIAL_COPY = [
  "Kartları destene ekle!",
  "Her bir kartın öğrenilme eşiği vardır!",
  'Bir kartı öğrenmek için "Öğrenmeye Başla" butonu ile quizleri tamamla.',
  "Kartın öğrenme eşiği kadar quiz çözdükten sonra kart otomatik olarak öğrenilir!",
  'Öğrenilen kartlar "Öğrenildi" destende ayrı olarak gözükür.',
  "Kart öğrendikçe puan kazan ve rütbe atla!",
  "Kart destelerini ana sayfadan görebilirsin.",
];

describe("PostPracticeTutorial", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.style.overflow = "";
    document.body.style.touchAction = "";
    document.body.style.overscrollBehavior = "";
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.style.overflow = "";
    document.body.style.touchAction = "";
    document.body.style.overscrollBehavior = "";
  });

  it("shows all seven steps in order and completes only after the final step", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 412 });
    const onComplete = vi.fn();
    const { container, unmount } = render(<PostPracticeTutorial onComplete={onComplete} />);

    const dialog = screen.getByRole("dialog", { name: "Learn practice tutorial" });
    expect(screen.getByText(TUTORIAL_COPY[0])).toBeInTheDocument();
    expect(dialog.querySelectorAll("span.h-2.w-2")).toHaveLength(7);
    expect(document.body.style.overflow).toBe("hidden");
    expect(document.body.style.touchAction).toBe("none");

    for (let step = 0; step < TUTORIAL_COPY.length; step += 1) {
      const buttonLabel = step === TUTORIAL_COPY.length - 1 ? "Bitir" : "İleri";
      act(() => vi.advanceTimersByTime(1300));
      const button = screen.getByRole("button", { name: buttonLabel });
      expect(button).not.toHaveClass("pointer-events-none");
      fireEvent.click(button);

      if (step < TUTORIAL_COPY.length - 1) {
        expect(screen.getByText(TUTORIAL_COPY[step + 1])).toBeInTheDocument();
        expect(onComplete).not.toHaveBeenCalled();
      }
    }

    expect(onComplete).toHaveBeenCalledOnce();
    expect(container.querySelector('[role="dialog"]')).toBeInTheDocument();
    unmount();
    expect(document.body.style.overflow).toBe("");
    expect(document.body.style.touchAction).toBe("");
    expect(document.body.style.overscrollBehavior).toBe("");
  });

  it("does not render or lock the page on desktop viewports", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1280 });

    render(<PostPracticeTutorial onComplete={vi.fn()} />);

    expect(screen.queryByRole("dialog", { name: "Learn practice tutorial" })).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
    expect(document.body.style.touchAction).toBe("");
  });
});
