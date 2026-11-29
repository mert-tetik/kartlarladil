import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MobileIntroEyes } from "@/features/auth/components/mobile-intro-eyes";

describe("MobileIntroEyes", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("continues the double blink cycle while mounted in the auth header", () => {
    vi.useFakeTimers();
    const { container } = render(
      <div className="mobile-auth-mascot-header__eyes" data-auth-mascot-header>
        <MobileIntroEyes className="relative size-full" />
      </div>,
    );
    const openEyes = container.querySelector<HTMLImageElement>('img[src*="intro-eyes.png"]');
    const closedEyes = container.querySelector<HTMLImageElement>('img[src*="intro-eyes_closed.png"]');

    expect(openEyes).toHaveStyle({ opacity: 1 });
    expect(closedEyes).toHaveStyle({ opacity: 0 });

    act(() => vi.advanceTimersByTime(2_000));
    expect(openEyes).toHaveStyle({ opacity: 0 });
    expect(closedEyes).toHaveStyle({ opacity: 1 });

    act(() => vi.advanceTimersByTime(130));
    expect(openEyes).toHaveStyle({ opacity: 1 });
    expect(closedEyes).toHaveStyle({ opacity: 0 });

    act(() => vi.advanceTimersByTime(110));
    expect(closedEyes).toHaveStyle({ opacity: 1 });
  });
});
