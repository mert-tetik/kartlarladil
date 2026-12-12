import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PageTransitionShell } from "@/components/page-transition-shell";
import { requestRouteTransition } from "@/lib/route-transition";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

describe("PageTransitionShell auth handoff", () => {
  afterEach(() => {
    delete document.documentElement.dataset.routeTransition;
  });

  it("removes its full-screen curtain state when the old session shell unmounts", () => {
    const view = render(<PageTransitionShell><div>Landing</div></PageTransitionShell>);

    act(() => requestRouteTransition());
    expect(document.documentElement.dataset.routeTransition).toBe("covering");

    view.unmount();
    expect(document.documentElement.dataset.routeTransition).toBeUndefined();
  });

  it("unblocks the current screen if a requested navigation never commits", () => {
    vi.useFakeTimers();
    try {
      const view = render(<PageTransitionShell><div>Landing</div></PageTransitionShell>);

      act(() => requestRouteTransition());
      expect(document.documentElement.dataset.routeTransition).toBe("covering");

      act(() => vi.advanceTimersByTime(2_000));
      expect(document.documentElement.dataset.routeTransition).toBeUndefined();

      view.unmount();
    } finally {
      vi.useRealTimers();
    }
  });
});
